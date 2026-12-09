package com.zoopass.jobs;

import static org.assertj.core.api.Assertions.assertThat;

import com.zoopass.security.JwtService;
import com.zoopass.support.CapturingEmailService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestUsers;
import com.zoopass.user.Role;
import com.zoopass.user.User;
import com.zoopass.user.UserRepository;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;

/** The background jobs, run directly (their crons are switched off in tests). */
@IntegrationTest
class ScheduledJobsTest {

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));

    @Autowired
    private ScheduledJobs jobs;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private CapturingEmailService mail;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private JwtService jwtService;

    private User owner;

    @BeforeEach
    void setUp() {
        owner = new TestUsers(userRepository, passwordEncoder, jwtService).create(Role.CUSTOMER);
    }

    @Test
    void visitorsOfTomorrowGetAReminder() {
        String visitor = TestUsers.uniqueEmail("tomorrow");
        String later = TestUsers.uniqueEmail("later");
        String unpaid = TestUsers.uniqueEmail("unpaid");
        order("PAID", TODAY.plusDays(1), visitor);
        order("PAID", TODAY.plusDays(2), later);
        order("PENDING_PAYMENT", TODAY.plusDays(1), unpaid);

        assertThat(jobs.sendVisitReminders()).isGreaterThanOrEqualTo(1);

        assertThat(mail.to(visitor)).singleElement().satisfies(sent -> {
            assertThat(sent.subject()).isEqualTo("ZooPass - Nhắc lịch tham quan ngày mai");
            assertThat(sent.html()).contains(owner.getFullName(), "Nguyễn Thị Minh Khai", "mã QR");
        });
        assertThat(mail.to(later)).isEmpty();
        assertThat(mail.to(unpaid)).isEmpty();

        // Running the job again (restart, second instance) does not email the visitor twice
        jobs.sendVisitReminders();
        assertThat(mail.to(visitor)).hasSize(1);
    }

    @Test
    void oneFailingAddressDoesNotStopTheOtherReminders() {
        String broken = "fail-" + TestUsers.uniqueEmail("broken");
        String fine = TestUsers.uniqueEmail("fine");
        order("PAID", TODAY.plusDays(1), broken);
        order("CONFIRMED", TODAY.plusDays(1), fine);

        jobs.sendVisitReminders();

        assertThat(mail.to(fine)).hasSize(1);
        assertThat(mail.to(broken)).isEmpty();
    }

    @Test
    void groupOrdersPastTheirVisitDateWithoutDepositExpire() {
        long missed = order("AWAITING_DEPOSIT", TODAY.minusDays(1), TestUsers.uniqueEmail("missed"));
        long upcoming = order("AWAITING_DEPOSIT", TODAY, TestUsers.uniqueEmail("today"));
        long paid = order("PAID", TODAY.minusDays(1), TestUsers.uniqueEmail("paid"));

        assertThat(jobs.expireUnconfirmedGroups()).isGreaterThanOrEqualTo(1);

        assertThat(status(missed)).isEqualTo("EXPIRED");
        assertThat(status(upcoming)).isEqualTo("AWAITING_DEPOSIT");
        assertThat(status(paid)).isEqualTo("PAID");
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM audit_logs WHERE entity_type = 'ORDER' AND entity_id = ?
                """, Integer.class, missed)).isPositive();
    }

    @Test
    void paymentLinksLeftPendingForADayAreCancelled() {
        long orderId = order("PENDING_PAYMENT", TODAY.plusDays(1), TestUsers.uniqueEmail("pay"));
        long old = payment(orderId, "2 days");
        long recent = payment(orderId, "1 hour");

        assertThat(jobs.cancelStalePayments()).isGreaterThanOrEqualTo(1);

        assertThat(paymentStatus(old)).isEqualTo("CANCELLED");
        assertThat(paymentStatus(recent)).isEqualTo("PENDING");
    }

    @Test
    void oldUsedOrExpiredTokensAreDeleted() {
        long expired = token("now() - interval '10 days'", "now() - interval '9 days'", null);
        long used = token("now() - interval '10 days'", "now() + interval '1 day'", "now() - interval '8 days'");
        long active = token("now() - interval '1 day'", "now() + interval '6 days'", null);

        assertThat(jobs.deleteStaleTokens()).isGreaterThanOrEqualTo(2);

        assertThat(tokenExists(expired)).isFalse();
        assertThat(tokenExists(used)).isFalse();
        assertThat(tokenExists(active)).isTrue();
    }

    private long order(String status, LocalDate visitDate, String contactEmail) {
        return jdbc.queryForObject("""
                INSERT INTO orders (order_code, user_id, order_type, status, visit_date, contact_email)
                VALUES (?, ?, 'GROUP', ?, ?, ?) RETURNING id
                """, Long.class, "ZP" + (System.nanoTime() % 1_000_000_000L), owner.getId(), status, visitDate,
                contactEmail);
    }

    private String status(long orderId) {
        return jdbc.queryForObject("SELECT status FROM orders WHERE id = ?", String.class, orderId);
    }

    private long payment(long orderId, String age) {
        return jdbc.queryForObject("""
                INSERT INTO payments (order_id, amount, method, purpose, transaction_ref, created_at)
                VALUES (?, 60000, 'VNPAY', 'FULL', ?, now() - CAST(? AS interval)) RETURNING id
                """, Long.class, orderId, "T" + System.nanoTime(), age);
    }

    private String paymentStatus(long id) {
        return jdbc.queryForObject("SELECT status FROM payments WHERE id = ?", String.class, id);
    }

    private long token(String createdAt, String expiresAt, String usedAt) {
        return jdbc.queryForObject("INSERT INTO user_tokens (user_id, token_hash, purpose, created_at, expires_at, used_at) "
                + "VALUES (?, ?, 'REFRESH', " + createdAt + ", " + expiresAt + ", " + (usedAt == null ? "NULL" : usedAt)
                + ") RETURNING id", Long.class, owner.getId(), "h" + System.nanoTime());
    }

    private boolean tokenExists(long id) {
        return jdbc.queryForObject("SELECT count(*) FROM user_tokens WHERE id = ?", Integer.class, id) == 1;
    }
}
