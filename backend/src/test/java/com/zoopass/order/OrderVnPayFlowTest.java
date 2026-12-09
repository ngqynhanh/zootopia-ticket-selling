package com.zoopass.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zoopass.security.JwtService;
import com.zoopass.support.CapturingEmailService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestUsers;
import com.zoopass.support.VnPayCallbacks;
import com.zoopass.user.Role;
import com.zoopass.user.User;
import com.zoopass.user.UserRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Orders paid through VNPay: the IPN moves the order through the state machine. */
@IntegrationTest
class OrderVnPayFlowTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private CapturingEmailService mail;

    private String bearer;
    private final LocalDate tomorrow = LocalDate.now(OrderRules.ZOO_ZONE).plusDays(1);

    @BeforeEach
    void setUp() {
        TestUsers users = new TestUsers(userRepository, passwordEncoder, jwtService);
        bearer = users.bearer(users.create(Role.CUSTOMER));
    }

    @Test
    void individualOrderBecomesPaidWhenVnPayConfirms() throws Exception {
        long orderId = id(post("/api/v1/orders", """
                {"visitDate":"%s","policyAccepted":true,"items":[{"ticketTypeId":%d,"quantity":2}]}
                """.formatted(tomorrow, type("GATE_ADULT"))));

        JsonNode link = link(orderId);
        assertThat(link.get("purpose").asText()).isEqualTo("FULL");
        ipn(link, "00");

        String body = order(orderId)
                .andExpect(jsonPath("$.status").value("PAID"))
                .andExpect(jsonPath("$.paidAmount").value(120000.0))
                .andReturn().getResponse().getContentAsString();

        // A receipt is emailed once the payment is committed
        JsonNode paid = objectMapper.readTree(body);
        assertThat(mail.to(paid.get("contactEmail").asText()))
                .filteredOn(sent -> sent.subject().contains("Biên nhận thanh toán"))
                .singleElement()
                .satisfies(sent -> assertThat(sent.html()).contains(paid.get("orderCode").asText(), "120.000 ₫"));

        // ... and the e-ticket is issued for the 2 visitors
        assertThat(jdbc.queryForObject("SELECT total_entries FROM tickets WHERE order_id = ?", Integer.class, orderId))
                .isEqualTo(2);
    }

    @Test
    void groupPaysDepositThenBalance() throws Exception {
        long orderId = id(post("/api/v1/group-bookings", """
                {"visitDate":"%s","category":"PRESCHOOL","organizationName":"Trường Mầm non Sơn Ca",
                 "contactName":"Cô Lan","contactPhone":"0901234567","guideLanguage":null,"policyAccepted":true,
                 "items":[{"ticketTypeId":%d,"visitorGroup":"STUDENT","quantity":30},
                          {"ticketTypeId":%d,"visitorGroup":"TEACHER","quantity":5}]}
                """.formatted(tomorrow, type("GATE_CHILD"), type("GATE_ADULT"))));
        JsonNode created = objectMapper.readTree(order(orderId).andReturn().getResponse().getContentAsString());
        assertThat(created.get("status").asText()).isEqualTo("AWAITING_DEPOSIT");

        JsonNode deposit = link(orderId);
        assertThat(deposit.get("purpose").asText()).isEqualTo("DEPOSIT");
        assertThat(deposit.get("amount").decimalValue())
                .isEqualByComparingTo(created.get("group").get("depositAmount").decimalValue());
        ipn(deposit, "00");
        order(orderId).andExpect(jsonPath("$.status").value("CONFIRMED"));
        // The group gets its e-ticket once the deposit is paid
        assertThat(jdbc.queryForObject("SELECT total_entries FROM tickets WHERE order_id = ?", Integer.class, orderId))
                .isEqualTo(35);

        // The balance is not paid online: the group pays it in cash at the counter and staff record it
        mockMvc.perform(MockMvcRequestBuilders.post("/api/v1/orders/" + orderId + "/payments/vnpay")
                        .header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isUnprocessableEntity());
        TestUsers users = new TestUsers(userRepository, passwordEncoder, jwtService);
        User cashier = users.create(Role.STAFF);
        mockMvc.perform(MockMvcRequestBuilders.post("/api/v1/orders/" + orderId + "/pay")
                        .header(HttpHeaders.AUTHORIZATION, users.bearer(cashier)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PAID"));
        order(orderId).andExpect(jsonPath("$.status").value("PAID"));
        Map<String, Object> cash = jdbc.queryForMap(
                "SELECT amount, status, received_by FROM payments WHERE order_id = ? AND method = 'CASH'", orderId);
        assertThat((BigDecimal) cash.get("amount")).isEqualByComparingTo(created.get("totalAmount").decimalValue()
                .subtract(deposit.get("amount").decimalValue()));
        assertThat(cash.get("status")).isEqualTo("SUCCESS");
        assertThat(((Number) cash.get("received_by")).longValue()).isEqualTo(cashier.getId());
        // ...and the group gets a receipt for it
        assertThat(mail.to(created.get("contactEmail").asText()))
                .anyMatch(sent -> sent.body().contains("tiền mặt tại quầy"));
        // A second click finds nothing left to collect
        mockMvc.perform(MockMvcRequestBuilders.post("/api/v1/orders/" + orderId + "/pay")
                        .header(HttpHeaders.AUTHORIZATION, users.bearer(cashier)))
                .andExpect(status().isUnprocessableEntity());
        // Paying the balance keeps the same ticket
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tickets WHERE order_id = ?", Integer.class, orderId))
                .isEqualTo(1);
    }

    @Test
    void cancelledPaymentLeavesTheOrderWaiting() throws Exception {
        long orderId = id(post("/api/v1/orders", """
                {"visitDate":"%s","policyAccepted":true,"items":[{"ticketTypeId":%d,"quantity":1}]}
                """.formatted(tomorrow, type("GATE_ADULT"))));
        ipn(link(orderId), "24");
        order(orderId).andExpect(jsonPath("$.status").value("PENDING_PAYMENT"));
    }

    @Test
    void moneyArrivingForACancelledOrderIsKeptForRefund() throws Exception {
        long orderId = id(post("/api/v1/orders", """
                {"visitDate":"%s","policyAccepted":true,"items":[{"ticketTypeId":%d,"quantity":1}]}
                """.formatted(tomorrow, type("GATE_ADULT"))));
        JsonNode link = link(orderId);
        mockMvc.perform(post("/api/v1/orders/" + orderId + "/cancel", "{}"))
                .andExpect(status().isOk());

        // VNPay must still get "00", or it retries forever
        ipn(link, "00");
        order(orderId).andExpect(jsonPath("$.status").value("CANCELLED"));
        assertThat(jdbc.queryForObject("SELECT status FROM payments WHERE id = ?", String.class,
                link.get("paymentId").asLong())).isEqualTo("SUCCESS");
    }

    private MockHttpServletRequestBuilder post(String path, String json) {
        return MockMvcRequestBuilders.post(path).header(HttpHeaders.AUTHORIZATION, bearer)
                .contentType(MediaType.APPLICATION_JSON).content(json);
    }

    private long id(MockHttpServletRequestBuilder create) throws Exception {
        String body = mockMvc.perform(create).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("id").asLong();
    }

    private JsonNode link(long orderId) throws Exception {
        String body = mockMvc.perform(MockMvcRequestBuilders.post("/api/v1/orders/" + orderId + "/payments/vnpay")
                        .header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body);
    }

    private void ipn(JsonNode link, String responseCode) throws Exception {
        mockMvc.perform(get("/api/v1/payments/vnpay/ipn")
                        .params(VnPayCallbacks.answer(link.get("paymentUrl").asText(), responseCode)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
    }

    private ResultActions order(long orderId) throws Exception {
        return mockMvc.perform(get("/api/v1/orders/" + orderId).header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk());
    }

    private long type(String code) {
        return jdbc.queryForObject("SELECT id FROM ticket_types WHERE code = ?", Long.class, code);
    }
}
