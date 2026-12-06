package com.zoopass.ticket;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zoopass.security.JwtService;
import com.zoopass.support.CapturingEmailService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestOrders;
import com.zoopass.support.TestUsers;
import com.zoopass.user.Role;
import com.zoopass.user.User;
import com.zoopass.user.UserRepository;
import java.io.ByteArrayInputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

/** E-ticket endpoints: listing, details, QR image, re-sending and manual issuing, with access rules. */
@IntegrationTest
class TicketApiTest {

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
    private CapturingEmailService mail;

    private TestUsers users;
    private TestOrders orders;
    private User owner;
    private String ownerBearer;
    private String staffBearer;
    private String contactEmail;
    private long orderId;

    @BeforeEach
    void setUp() {
        users = new TestUsers(userRepository, passwordEncoder, jwtService);
        orders = new TestOrders(jdbc);
        owner = users.create(Role.CUSTOMER);
        ownerBearer = users.bearer(owner);
        staffBearer = users.bearer(Role.STAFF);
        contactEmail = TestUsers.uniqueEmail("contact");
        orderId = orders.order(owner.getId(), "PAID", contactEmail);
        orders.ticket(orderId, "GATE_ADULT", 2).ticket(orderId, "GATE_CHILD", 1);
    }

    @Test
    void staffIssuesTheTicketAndTheOwnerSeesIt() throws Exception {
        long ticketId = issue();

        mockMvc.perform(get("/api/v1/tickets/me").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(ticketId))
                .andExpect(jsonPath("$.content[0].totalEntries").value(3))
                .andExpect(jsonPath("$.content[0].status").value("ACTIVE"))
                .andExpect(jsonPath("$.content[0].qrToken").doesNotExist());

        mockMvc.perform(get("/api/v1/tickets/" + ticketId).header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.qrImageUrl").value("/api/v1/tickets/" + ticketId + "/qr"));

        // Issuing again is harmless
        mockMvc.perform(post("/api/v1/orders/" + orderId + "/tickets").header(HttpHeaders.AUTHORIZATION, staffBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(ticketId));
        assertThat(mail.to(contactEmail)).hasSize(1);
    }

    @Test
    void qrImageIsAPngThatOnlyTheOwnerOrStaffCanGet() throws Exception {
        long ticketId = issue();

        byte[] png = mockMvc.perform(get("/api/v1/tickets/" + ticketId + "/qr").param("size", "250")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, "image/png"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(ImageIO.read(new ByteArrayInputStream(png)).getWidth()).isEqualTo(250);

        mockMvc.perform(get("/api/v1/tickets/" + ticketId + "/qr").header(HttpHeaders.AUTHORIZATION, staffBearer))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/tickets/" + ticketId + "/qr")
                        .header(HttpHeaders.AUTHORIZATION, users.bearer(Role.CUSTOMER)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/tickets/" + ticketId + "/qr")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/tickets/" + ticketId + "/qr").param("size", "5000")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("size"));
    }

    @Test
    void ownerCanResendTheEmail() throws Exception {
        long ticketId = issue();

        mockMvc.perform(post("/api/v1/tickets/" + ticketId + "/resend-email").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isAccepted());
        assertThat(mail.to(contactEmail)).hasSize(2);

        mockMvc.perform(post("/api/v1/tickets/" + ticketId + "/resend-email").header(HttpHeaders.AUTHORIZATION, staffBearer))
                .andExpect(status().isForbidden());

        // At most one resend per 5 minutes per ticket: the contact address could be someone else's inbox
        mockMvc.perform(post("/api/v1/tickets/" + ticketId + "/resend-email").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"));
        assertThat(mail.to(contactEmail)).hasSize(2);

        jdbc.update("UPDATE audit_logs SET created_at = now() - interval '6 minutes' "
                + "WHERE action = 'TICKET_EMAIL_RESENT' AND entity_id = ?", ticketId);
        mockMvc.perform(post("/api/v1/tickets/" + ticketId + "/resend-email").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isAccepted());
        assertThat(mail.to(contactEmail)).hasSize(3);
    }

    @Test
    void onlyStaffIssueManuallyAndOnlyForPaidOrders() throws Exception {
        mockMvc.perform(post("/api/v1/orders/" + orderId + "/tickets").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isForbidden());

        long unpaid = orders.order(owner.getId(), "PENDING_PAYMENT", contactEmail);
        orders.ticket(unpaid, "GATE_ADULT", 1);
        mockMvc.perform(post("/api/v1/orders/" + unpaid + "/tickets").header(HttpHeaders.AUTHORIZATION, staffBearer))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("BUSINESS_RULE_VIOLATION"));
    }

    @Test
    void statusFilterMatchesTheStatusShown() throws Exception {
        long ticketId = issue();
        // Past its expiry, but no job has rewritten the row yet: it is still ACTIVE in the database
        jdbc.update("UPDATE tickets SET issued_at = now() - interval '31 days', expires_at = now() - interval '1 hour' "
                + "WHERE id = ?", ticketId);

        mockMvc.perform(get("/api/v1/tickets/me").param("status", "ACTIVE").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(jsonPath("$.totalElements").value(0));
        mockMvc.perform(get("/api/v1/tickets/me").param("status", "EXPIRED").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].status").value("EXPIRED"));

        jdbc.update("UPDATE tickets SET expires_at = now() + interval '1 day' WHERE id = ?", ticketId);
        mockMvc.perform(get("/api/v1/tickets/me").param("status", "ACTIVE").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].status").value("ACTIVE"));
        mockMvc.perform(get("/api/v1/tickets/me").param("status", "EXPIRED").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(jsonPath("$.totalElements").value(0));
    }

    @Test
    void customersWithoutOrdersHaveNoTickets() throws Exception {
        mockMvc.perform(get("/api/v1/tickets/me").header(HttpHeaders.AUTHORIZATION, users.bearer(Role.CUSTOMER)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0))
                .andExpect(jsonPath("$.from").value(0));
    }

    private long issue() throws Exception {
        String body = mockMvc.perform(post("/api/v1/orders/" + orderId + "/tickets")
                        .header(HttpHeaders.AUTHORIZATION, staffBearer))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return Long.parseLong(body.replaceAll(".*\"id\":(\\d+).*", "$1"));
    }
}
