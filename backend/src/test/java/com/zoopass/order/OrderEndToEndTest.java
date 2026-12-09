package com.zoopass.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.zoopass.security.JwtService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestUsers;
import com.zoopass.user.Role;
import com.zoopass.user.UserRepository;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The order module wired to the others: paying an order issues its e-ticket (individual orders here, VNPay in
 * {@link OrderVnPayFlowTest}), and reviewing a group's documents moves the group order on.
 */
@IntegrationTest
class OrderEndToEndTest {

    @Autowired MockMvc mockMvc;
    @Autowired UserRepository userRepository;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JwtService jwtService;
    @Autowired JdbcTemplate jdbc;

    @Test
    void individualOrderGetsItsTicketWhenPaid() throws Exception {
        TestUsers users = new TestUsers(userRepository, passwordEncoder, jwtService);
        String bearer = users.bearer(Role.CUSTOMER);
        String body = mockMvc.perform(post("/api/v1/orders").header(HttpHeaders.AUTHORIZATION, bearer)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"visitDate":"%s","policyAccepted":true,"items":[{"ticketTypeId":%d,"quantity":3}]}
                                """.formatted(LocalDate.now(OrderRules.ZOO_ZONE).plusDays(1), type("GATE_ADULT"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long id = OrderApiTest.id(body);
        mockMvc.perform(post("/api/v1/orders/" + id + "/pay").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT total_entries FROM tickets WHERE order_id = ?", Integer.class, id))
                .isEqualTo(3);
        mockMvc.perform(get("/api/v1/tickets/me").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].orderId").value(id))
                .andExpect(jsonPath("$.content[0].status").value("ACTIVE"));

        // The order page asks for this order's ticket; someone else's order gives nothing
        mockMvc.perform(get("/api/v1/tickets/me").param("orderId", String.valueOf(id))
                        .header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].totalEntries").value(3));
        mockMvc.perform(get("/api/v1/tickets/me").param("orderId", String.valueOf(id))
                        .header(HttpHeaders.AUTHORIZATION, users.bearer(Role.CUSTOMER)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(0));
    }

    @Test
    void welfareGroupUploadsReviewDepositTicket() throws Exception {
        TestUsers users = new TestUsers(userRepository, passwordEncoder, jwtService);
        String bearer = users.bearer(Role.CUSTOMER);
        String staff = users.bearer(Role.STAFF);
        String body = mockMvc.perform(post("/api/v1/group-bookings").header(HttpHeaders.AUTHORIZATION, bearer)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"visitDate":"%s","category":"SOCIAL_WELFARE","organizationName":"Mái ấm Hoa Hồng",
                                 "contactName":"Cô Mai","contactPhone":"0901234567","policyAccepted":true,
                                 "items":[{"ticketTypeId":%d,"visitorGroup":"BENEFICIARY","quantity":10},
                                          {"ticketTypeId":%d,"visitorGroup":"SUPPORT_STAFF","quantity":2}]}
                                """.formatted(LocalDate.now(OrderRules.ZOO_ZONE).plusDays(2), type("GATE_ADULT"),
                                type("GATE_ADULT"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long orderId = OrderApiTest.id(body);
        long bookingId = ((Number) JsonPath.read(body, "$.group.id")).longValue();

        MockMultipartFile pdf = new MockMultipartFile("file", "xac-nhan.pdf", "application/pdf",
                "%PDF-1.7\nZooPass\n%%EOF".getBytes(StandardCharsets.ISO_8859_1));
        String doc = mockMvc.perform(multipart("/api/v1/group-bookings/" + bookingId + "/documents").file(pdf)
                        .param("documentType", "CONFIRMATION_LETTER").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long docId = OrderApiTest.id(doc);

        mockMvc.perform(patch("/api/v1/verifications/" + docId + "/review").header(HttpHeaders.AUTHORIZATION, staff)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"approved\":true}"))
                .andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT status FROM orders WHERE id = ?", String.class, orderId))
                .isEqualTo("APPROVED");

        mockMvc.perform(post("/api/v1/orders/" + orderId + "/pay").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIRMED"));
        assertThat(jdbc.queryForObject("SELECT total_entries FROM tickets WHERE order_id = ?", Integer.class, orderId))
                .isEqualTo(12);
        // The balance is paid in cash at the counter: the customer cannot pay it, staff record it
        mockMvc.perform(post("/api/v1/orders/" + orderId + "/pay").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isUnprocessableEntity());
        mockMvc.perform(post("/api/v1/orders/" + orderId + "/pay").header(HttpHeaders.AUTHORIZATION, staff))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PAID"));
        assertThat(jdbc.queryForObject("SELECT method || '/' || purpose FROM payments WHERE order_id = ?",
                String.class, orderId)).isEqualTo("CASH/REMAINING");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tickets WHERE order_id = ?", Integer.class, orderId))
                .isEqualTo(1);
    }

    @Test
    void aRejectedDocumentRejectsTheGroupUntilANewOneIsApproved() throws Exception {
        TestUsers users = new TestUsers(userRepository, passwordEncoder, jwtService);
        String bearer = users.bearer(Role.CUSTOMER);
        String staff = users.bearer(Role.STAFF);
        String body = mockMvc.perform(post("/api/v1/group-bookings").header(HttpHeaders.AUTHORIZATION, bearer)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"visitDate":"%s","category":"REVOLUTIONARY_MERIT","organizationName":"Hội Cựu chiến binh P.1",
                                 "contactName":"Chú Hùng","contactPhone":"0901234567","policyAccepted":true,
                                 "items":[{"ticketTypeId":%d,"visitorGroup":"BENEFICIARY","quantity":10},
                                          {"ticketTypeId":%d,"visitorGroup":"GENERAL","quantity":10}]}
                                """.formatted(LocalDate.now(OrderRules.ZOO_ZONE).plusDays(3), type("GATE_ADULT"),
                                type("TRAIN_ADULT"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long orderId = OrderApiTest.id(body);
        long bookingId = ((Number) JsonPath.read(body, "$.group.id")).longValue();

        long first = upload(bookingId, bearer);
        review(first, "{\"approved\":false,\"note\":\"Ảnh mờ\"}", staff).andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT status FROM orders WHERE id = ?", String.class, orderId))
                .isEqualTo("REJECTED");
        assertThat(jdbc.queryForObject("SELECT reject_reason FROM group_bookings WHERE id = ?", String.class, bookingId))
                .isEqualTo("Ảnh mờ");

        long second = upload(bookingId, bearer);
        mockMvc.perform(post("/api/v1/orders/" + orderId + "/resubmit").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING_VERIFICATION"));
        review(second, "{\"approved\":true}", staff).andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT status FROM orders WHERE id = ?", String.class, orderId))
                .isEqualTo("APPROVED");
    }

    private long upload(long bookingId, String bearer) throws Exception {
        MockMultipartFile pdf = new MockMultipartFile("file", "giay-to.pdf", "application/pdf",
                "%PDF-1.7\nZooPass\n%%EOF".getBytes(StandardCharsets.ISO_8859_1));
        return OrderApiTest.id(mockMvc.perform(multipart("/api/v1/group-bookings/" + bookingId + "/documents")
                        .file(pdf).param("documentType", "MERIT_CERTIFICATE").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
    }

    private org.springframework.test.web.servlet.ResultActions review(long documentId, String json, String bearer)
            throws Exception {
        return mockMvc.perform(patch("/api/v1/verifications/" + documentId + "/review")
                .header(HttpHeaders.AUTHORIZATION, bearer).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private long type(String code) {
        return jdbc.queryForObject("SELECT id FROM ticket_types WHERE code = ?", Long.class, code);
    }
}
