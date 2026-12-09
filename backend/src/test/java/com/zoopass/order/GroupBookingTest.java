package com.zoopass.order;

import static com.zoopass.order.OrderApiTest.assertMoney;
import static com.zoopass.order.OrderApiTest.id;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.zoopass.order.group.GroupBookingService;
import com.zoopass.security.JwtService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestUsers;
import com.zoopass.user.Role;
import com.zoopass.user.User;
import com.zoopass.user.UserRepository;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Group bookings: policy pricing, guides, deposit, verification outcome and payments. */
@IntegrationTest
class GroupBookingTest {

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
    private GroupBookingService groupBookingService;

    private TestUsers users;
    private String bearer;
    private User staff;
    private final LocalDate tomorrow = LocalDate.now(OrderRules.ZOO_ZONE).plusDays(1);

    @BeforeEach
    void setUp() {
        users = new TestUsers(userRepository, passwordEncoder, jwtService);
        bearer = users.bearer(users.create(Role.CUSTOMER));
        staff = users.create(Role.STAFF);
    }

    @Test
    void preschoolGroupGetsStudentDiscountFreeTeachersGuideAndDeposit() throws Exception {
        String body = create("PRESCHOOL", "VI", """
                {"ticketTypeId":%d,"visitorGroup":"STUDENT","quantity":30},
                {"ticketTypeId":%d,"visitorGroup":"TEACHER","quantity":5},
                {"ticketTypeId":%d,"visitorGroup":"STUDENT","quantity":30}
                """.formatted(type("GATE_CHILD"), type("GATE_ADULT"), type("TRAIN_CHILD")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.type").value("GROUP"))
                .andExpect(jsonPath("$.status").value("AWAITING_DEPOSIT"))
                .andExpect(jsonPath("$.group.verificationStatus").value("NOT_REQUIRED"))
                .andExpect(jsonPath("$.group.totalVisitors").value(35))
                .andExpect(jsonPath("$.group.guideCount").value(1))
                .andExpect(jsonPath("$.group.guideLanguage").value("VI"))
                .andExpect(jsonPath("$.group.usesTrain").value(true))
                // students, 3 free teachers (1 per 10 students), 2 paying teachers, train, guide
                .andExpect(jsonPath("$.items.length()").value(5))
                .andReturn().getResponse().getContentAsString();
        // 30 x 24 000 (40% off) + 2 x 60 000 + 30 x 18 000 (10% off train) + 300 000 guide
        assertMoney(body, "$.totalAmount", "1680000");
        assertMoney(body, "$.subtotal", "2400000");
        assertMoney(body, "$.group.depositAmount", "504000");
        assertMoney(body, "$.nextPayment", "504000");
        long id = id(body);

        String deposit = pay(id).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIRMED"))
                .andReturn().getResponse().getContentAsString();
        assertMoney(deposit, "$.paidAmount", "504000");
        assertMoney(deposit, "$.nextPayment", "1176000");

        // The balance is paid in cash at the counter: only staff record it
        pay(id).andExpect(status().isUnprocessableEntity());
        String balance = mockMvc.perform(post("/api/v1/orders/" + id + "/pay")
                        .header(HttpHeaders.AUTHORIZATION, users.bearer(staff)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PAID"))
                .andReturn().getResponse().getContentAsString();
        assertMoney(balance, "$.paidAmount", "1680000");
        assertMoney(balance, "$.nextPayment", "0");
    }

    @Test
    void documentGroupsWaitForVerificationBeforeTheDeposit() throws Exception {
        String body = create("SOCIAL_WELFARE", null, """
                {"ticketTypeId":%d,"visitorGroup":"BENEFICIARY","quantity":12},
                {"ticketTypeId":%d,"visitorGroup":"SUPPORT_STAFF","quantity":3}
                """.formatted(type("GATE_ADULT"), type("GATE_ADULT")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING_VERIFICATION"))
                .andExpect(jsonPath("$.group.verificationStatus").value("PENDING"))
                .andReturn().getResponse().getContentAsString();
        assertMoney(body, "$.totalAmount", "90000"); // beneficiaries free, staff 50% off
        long id = id(body);
        long bookingId = ((Number) JsonPath.read(body, "$.group.id")).longValue();

        pay(id).andExpect(status().isUnprocessableEntity());

        groupBookingService.applyVerificationResult(bookingId, false, "Thiếu danh sách", staff.getId());
        fetch(id).andExpect(jsonPath("$.status").value("REJECTED"))
                .andExpect(jsonPath("$.group.rejectReason").value("Thiếu danh sách"));

        // Sending it back needs a new document for staff to review
        mockMvc.perform(post("/api/v1/orders/" + id + "/resubmit").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isUnprocessableEntity());
        jdbc.update("""
                INSERT INTO verifications (uploaded_by, group_booking_id, order_id, document_type, file_url,
                                           original_file_name, mime_type, file_size_bytes)
                SELECT o.user_id, ?, o.id, 'BENEFICIARY_LIST', 'verifications/new.pdf', 'new.pdf', 'application/pdf', 10
                FROM orders o WHERE o.id = ?
                """, bookingId, id);
        mockMvc.perform(post("/api/v1/orders/" + id + "/resubmit").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING_VERIFICATION"))
                .andExpect(jsonPath("$.group.verificationStatus").value("PENDING"));

        groupBookingService.applyVerificationResult(bookingId, true, null, staff.getId());
        // A late rejection of another document no longer changes an approved booking
        groupBookingService.applyVerificationResult(bookingId, false, "late", staff.getId());
        fetch(id).andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.group.verificationStatus").value("APPROVED"));

        pay(id).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CONFIRMED"));
    }

    @Test
    void groupRules() throws Exception {
        // too small
        create("STANDARD", null, """
                {"ticketTypeId":%d,"visitorGroup":"ADULT","quantity":9}
                """.formatted(type("GATE_ADULT")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("items"));
        // passes are not sold to groups
        create("STANDARD", null, """
                {"ticketTypeId":%d,"visitorGroup":"ADULT","quantity":10},
                {"ticketTypeId":%d,"visitorGroup":"ADULT","quantity":1}
                """.formatted(type("GATE_ADULT"), type("PASS_BOOK_ADULT")))
                .andExpect(status().isBadRequest());
        // one guide per 50 visitors, rounded up; STANDARD = 10% off for everyone
        String body = create("STANDARD", "EN", """
                {"ticketTypeId":%d,"visitorGroup":"ADULT","quantity":101}
                """.formatted(type("GATE_ADULT")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.group.guideCount").value(3))
                .andReturn().getResponse().getContentAsString();
        assertMoney(body, "$.totalAmount", String.valueOf(101 * 54_000 + 3 * 500_000));
    }

    @Test
    void policiesAreListed() throws Exception {
        mockMvc.perform(get("/api/v1/group-policies").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(4))
                .andExpect(jsonPath("$[?(@.category=='SOCIAL_WELFARE')].requiresVerification").value(true));
    }

    private ResultActions create(String category, String guideLanguage, String items) throws Exception {
        String guide = guideLanguage == null ? "null" : "\"" + guideLanguage + "\"";
        return mockMvc.perform(post("/api/v1/group-bookings").header(HttpHeaders.AUTHORIZATION, bearer)
                .contentType(MediaType.APPLICATION_JSON).content("""
                        {"visitDate":"%s","category":"%s","organizationName":"Trường Mầm non Sơn Ca",
                         "contactName":"Cô Lan","contactPhone":"0901234567","guideLanguage":%s,
                         "policyAccepted":true,"items":[%s]}
                        """.formatted(tomorrow, category, guide, items)));
    }

    private ResultActions pay(long id) throws Exception {
        return mockMvc.perform(post("/api/v1/orders/" + id + "/pay").header(HttpHeaders.AUTHORIZATION, bearer));
    }

    private ResultActions fetch(long id) throws Exception {
        return mockMvc.perform(get("/api/v1/orders/" + id).header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk());
    }

    private long type(String code) {
        return jdbc.queryForObject("SELECT id FROM ticket_types WHERE code = ?", Long.class, code);
    }
}
