package com.zoopass.verification;

import static com.zoopass.verification.VerificationUploadTest.pdf;
import static com.zoopass.verification.VerificationUploadTest.upload;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zoopass.security.CurrentUser;
import com.zoopass.security.JwtService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestBookings;
import com.zoopass.support.TestUsers;
import com.zoopass.user.Role;
import com.zoopass.user.User;
import com.zoopass.user.UserRepository;
import com.zoopass.verification.dto.ReviewRequests;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MockMvc;

/** Staff review queue and decisions, including the event handed to the group-booking module. */
@IntegrationTest
@RecordApplicationEvents
class VerificationReviewTest {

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
    private ApplicationEvents events;
    @Autowired
    private VerificationReviewService reviewService;
    @Autowired
    private PlatformTransactionManager transactionManager;

    private TestUsers users;
    private String ownerBearer;
    private String staffBearer;
    private User staff;
    private long bookingId;

    @BeforeEach
    void setUp() {
        users = new TestUsers(userRepository, passwordEncoder, jwtService);
        User owner = users.create(Role.CUSTOMER);
        ownerBearer = users.bearer(owner);
        staff = users.create(Role.STAFF);
        staffBearer = users.bearer(staff);
        bookingId = new TestBookings(jdbc).groupBooking(owner.getId(), "PENDING_VERIFICATION");
    }

    @Test
    void staffSeePendingDocumentsWithTheOrganization() throws Exception {
        long documentId = uploadDocument();

        mockMvc.perform(get("/api/v1/verifications").param("groupBookingId", String.valueOf(bookingId))
                        .header(HttpHeaders.AUTHORIZATION, staffBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].document.id").value(documentId))
                .andExpect(jsonPath("$.content[0].organizationName").value("Mái ấm Hoa Hồng"))
                .andExpect(jsonPath("$.content[*].document.status", everyItem(is("PENDING"))));
    }

    @Test
    void onlyStaffManagersAndAdminsUseTheQueue() throws Exception {
        mockMvc.perform(get("/api/v1/verifications").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/verifications").header(HttpHeaders.AUTHORIZATION, users.bearer(Role.MANAGER)))
                .andExpect(status().isOk());
        long documentId = uploadDocument();
        mockMvc.perform(review(documentId, "{\"approved\":true}", ownerBearer)).andExpect(status().isForbidden());
    }

    @Test
    void approvingPublishesTheEventAndLocksTheDocument() throws Exception {
        long documentId = uploadDocument();

        mockMvc.perform(review(documentId, "{\"approved\":true,\"note\":\"Giấy tờ hợp lệ\"}", staffBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.reviewerId").value(staff.getId()))
                .andExpect(jsonPath("$.reviewedAt").isNotEmpty());

        assertThat(events.stream(VerificationReviewedEvent.class))
                .containsExactly(new VerificationReviewedEvent(documentId, bookingId,
                        jdbc.queryForObject("SELECT order_id FROM group_bookings WHERE id = ?", Long.class, bookingId),
                        true, "Giấy tờ hợp lệ", staff.getId()));

        // Decided documents cannot be reviewed again or deleted by the customer
        mockMvc.perform(review(documentId, "{\"approved\":false,\"note\":\"x\"}", staffBearer))
                .andExpect(status().isUnprocessableEntity());
        mockMvc.perform(delete("/api/v1/verifications/" + documentId).header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isUnprocessableEntity());

        mockMvc.perform(get("/api/v1/audit-logs").param("action", "DOCUMENT_REVIEWED")
                        .param("entityId", String.valueOf(documentId))
                        .header(HttpHeaders.AUTHORIZATION, users.bearer(Role.ADMIN)))
                .andExpect(jsonPath("$.content[0].newValue.status").value("APPROVED"));
    }

    @Test
    void rejectingRequiresAReason() throws Exception {
        long documentId = uploadDocument();

        mockMvc.perform(review(documentId, "{\"approved\":false}", staffBearer))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[*].field", hasItem("noteForRejection")));

        mockMvc.perform(review(documentId, "{\"approved\":false,\"note\":\"Ảnh mờ, vui lòng chụp lại\"}", staffBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("REJECTED"))
                .andExpect(jsonPath("$.reviewerNote").value("Ảnh mờ, vui lòng chụp lại"));

        mockMvc.perform(get("/api/v1/verifications").param("status", "REJECTED")
                        .param("groupBookingId", String.valueOf(bookingId))
                        .header(HttpHeaders.AUTHORIZATION, staffBearer))
                .andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    void staffCannotApproveTheirOwnUpload() throws Exception {
        long ownBooking = new TestBookings(jdbc).groupBooking(staff.getId(), "PENDING_VERIFICATION");
        String location = mockMvc.perform(upload(ownBooking, pdf("mine.pdf"), "OTHER")
                        .header(HttpHeaders.AUTHORIZATION, staffBearer))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getHeader(HttpHeaders.LOCATION);
        long documentId = Long.parseLong(location.substring(location.lastIndexOf('/') + 1));

        mockMvc.perform(review(documentId, "{\"approved\":true}", staffBearer))
                .andExpect(status().isUnprocessableEntity());
    }

    @Test
    void documentsCanOnlyBeReviewedWhileTheOrderAwaitsVerification() throws Exception {
        long documentId = uploadDocument();
        // e.g. another document was enough and the order has already been approved
        jdbc.update("UPDATE orders SET status = 'APPROVED' "
                + "WHERE id = (SELECT order_id FROM group_bookings WHERE id = ?)", bookingId);

        mockMvc.perform(review(documentId, "{\"approved\":true}", staffBearer))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("BUSINESS_RULE_VIOLATION"));
        assertThat(events.stream(VerificationReviewedEvent.class)).isEmpty();
        assertThat(jdbc.queryForObject("SELECT status FROM verifications WHERE id = ?", String.class, documentId))
                .isEqualTo("PENDING");
    }

    @Test
    void aRolledBackReviewLeavesNoAuditEntry() throws Exception {
        long documentId = uploadDocument();

        new TransactionTemplate(transactionManager).executeWithoutResult(tx -> {
            reviewService.review(CurrentUser.from(staff), documentId, new ReviewRequests.Review(true, null));
            tx.setRollbackOnly(); // e.g. the order module's listener failed
        });

        assertThat(jdbc.queryForObject("SELECT status FROM verifications WHERE id = ?", String.class, documentId))
                .isEqualTo("PENDING");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE action = 'DOCUMENT_REVIEWED' "
                + "AND entity_id = ?", Integer.class, documentId)).isZero();
    }

    private long uploadDocument() throws Exception {
        String location = mockMvc.perform(upload(bookingId, pdf("danh-sach.pdf"), "BENEFICIARY_LIST")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getHeader(HttpHeaders.LOCATION);
        return Long.parseLong(location.substring(location.lastIndexOf('/') + 1));
    }

    private static org.springframework.test.web.servlet.RequestBuilder review(long id, String body, String bearer) {
        return patch("/api/v1/verifications/" + id + "/review").header(HttpHeaders.AUTHORIZATION, bearer)
                .contentType(MediaType.APPLICATION_JSON).content(body);
    }
}
