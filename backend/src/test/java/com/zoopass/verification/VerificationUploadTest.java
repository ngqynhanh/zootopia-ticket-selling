package com.zoopass.verification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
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
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Uploading, listing, downloading and deleting proof documents, with access rules. */
@IntegrationTest
class VerificationUploadTest {

    static final byte[] PDF = "%PDF-1.7\nZooPass test document\n%%EOF".getBytes(StandardCharsets.ISO_8859_1);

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
    private VerificationService verificationService;
    @Autowired
    private PlatformTransactionManager transactionManager;

    private TestUsers users;
    private User owner;
    private String ownerBearer;
    private long bookingId;

    @BeforeEach
    void setUp() {
        users = new TestUsers(userRepository, passwordEncoder, jwtService);
        owner = users.create(Role.CUSTOMER);
        ownerBearer = users.bearer(owner);
        bookingId = new TestBookings(jdbc).groupBooking(owner.getId(), "SUBMITTED");
    }

    @Test
    void ownerUploadsListsAndDownloadsADocument() throws Exception {
        String location = mockMvc.perform(upload(bookingId, pdf("Giấy xác nhận mái ấm.pdf"), "CONFIRMATION_LETTER")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isCreated())
                .andExpect(header().exists(HttpHeaders.LOCATION))
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.mimeType").value("application/pdf"))
                .andExpect(jsonPath("$.originalFileName").value("Giấy xác nhận mái ấm.pdf"))
                .andExpect(jsonPath("$.fileUrl").value(containsString("/file")))
                .andReturn().getResponse().getHeader(HttpHeaders.LOCATION);

        mockMvc.perform(get("/api/v1/group-bookings/" + bookingId + "/documents")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].documentType").value("CONFIRMATION_LETTER"));

        mockMvc.perform(get(location + "/file").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, "application/pdf"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("inline")))
                .andExpect(content().bytes(PDF));
    }

    @Test
    void staffCanViewButOtherCustomersCannot() throws Exception {
        String location = uploadPdf();
        String otherCustomer = users.bearer(Role.CUSTOMER);

        mockMvc.perform(get(location + "/file").header(HttpHeaders.AUTHORIZATION, otherCustomer))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/group-bookings/" + bookingId + "/documents")
                        .header(HttpHeaders.AUTHORIZATION, otherCustomer))
                .andExpect(status().isForbidden());
        mockMvc.perform(upload(bookingId, pdf("x.pdf"), "OTHER").header(HttpHeaders.AUTHORIZATION, otherCustomer))
                .andExpect(status().isForbidden());

        mockMvc.perform(get(location + "/file").header(HttpHeaders.AUTHORIZATION, users.bearer(Role.STAFF)))
                .andExpect(status().isOk());
        mockMvc.perform(get(location + "/file")).andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsFilesThatAreNotReallyDocuments() throws Exception {
        MockMultipartFile fakeJpg = new MockMultipartFile("file", "photo.jpg", "image/jpeg",
                new byte[] {'M', 'Z', (byte) 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0});
        mockMvc.perform(upload(bookingId, fakeJpg, "ID_CARD").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("file"));

        mockMvc.perform(upload(bookingId, new MockMultipartFile("file", "empty.pdf", "application/pdf", new byte[0]),
                        "OTHER").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isBadRequest());

        byte[] tooBig = new byte[5 * 1024 * 1024 + 1];
        System.arraycopy(PDF, 0, tooBig, 0, PDF.length);
        mockMvc.perform(upload(bookingId, new MockMultipartFile("file", "big.pdf", "application/pdf", tooBig), "OTHER")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.code").value("PAYLOAD_TOO_LARGE"));
    }

    @Test
    void missingFileOrUnknownTypeIsABadRequest() throws Exception {
        mockMvc.perform(multipart("/api/v1/group-bookings/" + bookingId + "/documents")
                        .param("documentType", "OTHER").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("file"));
        mockMvc.perform(upload(bookingId, pdf("a.pdf"), "PASSPORT").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("documentType"));
    }

    @Test
    void noUploadsOnceTheOrderIsDecided() throws Exception {
        long confirmed = new TestBookings(jdbc).groupBooking(owner.getId(), "CONFIRMED");
        mockMvc.perform(upload(confirmed, pdf("late.pdf"), "OTHER").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("BUSINESS_RULE_VIOLATION"));
    }

    @Test
    void unknownBookingIs404() throws Exception {
        mockMvc.perform(upload(999_999_999L, pdf("a.pdf"), "OTHER").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isNotFound());
    }

    @Test
    void ownerDeletesAPendingDocumentAndItsFile() throws Exception {
        String location = uploadPdf();
        String key = jdbc.queryForObject("SELECT file_url FROM verifications WHERE id = ?", String.class,
                Long.valueOf(location.substring(location.lastIndexOf('/') + 1)));

        mockMvc.perform(delete(location).header(HttpHeaders.AUTHORIZATION, users.bearer(Role.STAFF)))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete(location).header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isNoContent());

        mockMvc.perform(get(location).header(HttpHeaders.AUTHORIZATION, ownerBearer)).andExpect(status().isNotFound());
        assertThat(java.nio.file.Path.of("target/test-uploads").resolve(key)).doesNotExist();
    }

    @Test
    void aRolledBackUploadLeavesNoFileAndNoAuditEntry() throws Exception {
        Path folder = Path.of("target/test-uploads/verifications");
        Set<Path> before = filesIn(folder);

        new TransactionTemplate(transactionManager).executeWithoutResult(tx -> {
            verificationService.upload(CurrentUser.from(owner), bookingId, DocumentType.OTHER, pdf("rollback.pdf"));
            tx.setRollbackOnly(); // e.g. the commit fails after the file was written
        });

        assertThat(filesIn(folder)).isEqualTo(before);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM verifications WHERE group_booking_id = ?",
                Integer.class, bookingId)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE action = 'DOCUMENT_UPLOADED' "
                + "AND new_value ->> 'groupBookingId' = ?", Integer.class, String.valueOf(bookingId))).isZero();
    }

    private static Set<Path> filesIn(Path folder) throws IOException {
        if (!Files.isDirectory(folder)) {
            return Set.of();
        }
        try (Stream<Path> files = Files.list(folder)) {
            return files.collect(Collectors.toSet());
        }
    }

    @Test
    void concurrentUploadsCannotPassTheDocumentLimit() throws Exception {
        for (int i = 0; i < VerificationService.MAX_DOCUMENTS_PER_BOOKING - 1; i++) {
            jdbc.update("""
                    INSERT INTO verifications (uploaded_by, group_booking_id, document_type, file_url,
                                               original_file_name, mime_type, file_size_bytes)
                    VALUES (?, ?, 'OTHER', 'verifications/none.pdf', 'old.pdf', 'application/pdf', 10)
                    """, owner.getId(), bookingId);
        }
        // One place left, two uploads at the same moment: exactly one may get it.
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                results.add(pool.submit(() -> {
                    start.await();
                    return mockMvc.perform(upload(bookingId, pdf("race.pdf"), "OTHER")
                            .header(HttpHeaders.AUTHORIZATION, ownerBearer)).andReturn().getResponse().getStatus();
                }));
            }
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> result : results) {
                statuses.add(result.get(30, TimeUnit.SECONDS));
            }
            assertThat(statuses).containsExactlyInAnyOrder(201, 422);
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM verifications WHERE group_booking_id = ?",
                Integer.class, bookingId)).isEqualTo(VerificationService.MAX_DOCUMENTS_PER_BOOKING);
    }

    private String uploadPdf() throws Exception {
        return mockMvc.perform(upload(bookingId, pdf("proof.pdf"), "BENEFICIARY_LIST")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getHeader(HttpHeaders.LOCATION);
    }

    static MockMultipartFile pdf(String name) {
        return new MockMultipartFile("file", name, "application/pdf", PDF);
    }

    static MockMultipartHttpServletRequestBuilder upload(long bookingId, MockMultipartFile file, String type) {
        return (MockMultipartHttpServletRequestBuilder) multipart("/api/v1/group-bookings/" + bookingId + "/documents")
                .file(file)
                .param("documentType", type);
    }
}
