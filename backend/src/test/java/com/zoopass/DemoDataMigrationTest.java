package com.zoopass;

import static org.assertj.core.api.Assertions.assertThat;

import com.zoopass.support.IntegrationTest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;

/**
 * The demo data (db/demo/R__demo_data.sql) loads on top of the real migrations when its location is
 * enabled, satisfies every constraint, can be run again without duplicating anything, and its accounts
 * can log in with the documented passwords.
 */
@IntegrationTest
@TestPropertySource(properties = "spring.flyway.locations=classpath:db/migration,classpath:db/demo")
class DemoDataMigrationTest {

    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    void loadsOnceWithWorkingAccountsAndConsistentOrders() throws IOException {
        assertThat(count("SELECT count(*) FROM orders WHERE order_code LIKE 'ZPDEMO%'")).isEqualTo(56);
        assertThat(count("SELECT count(*) FROM users WHERE email LIKE 'khach%@zoopass.test'")).isEqualTo(30);
        assertThat(count("SELECT count(*) FROM promotions")).isEqualTo(4);

        // Group bookings that need documents: one per review state, so staff have a queue to demo
        assertThat(count("""
                SELECT count(*) FROM orders o JOIN group_bookings g ON g.order_id = o.id
                WHERE o.status = 'PENDING_VERIFICATION' AND g.verification_status = 'PENDING'""")).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM verifications WHERE status = 'PENDING'")).isEqualTo(4);
        assertThat(count("""
                SELECT count(*) FROM orders o JOIN group_bookings g ON g.order_id = o.id
                WHERE o.status = 'REJECTED' AND g.verification_status = 'REJECTED'""")).isEqualTo(1);
        // Every reviewed document names its reviewer
        assertThat(count("SELECT count(*) FROM verifications WHERE status <> 'PENDING' AND reviewer_id IS NULL"))
                .isZero();
        // Order totals match their lines
        assertThat(count("""
                SELECT count(*) FROM orders o
                WHERE o.order_code LIKE 'ZPDEMO%'
                  AND o.total_amount <> (SELECT sum(i.line_total) FROM order_items i WHERE i.order_id = o.id)""")).isZero();
        assertThat(count("""
                SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM orders) + (SELECT count(*) FROM order_items)
                     + (SELECT count(*) FROM payments) + (SELECT count(*) FROM tickets) + (SELECT count(*) FROM check_ins)
                     + (SELECT count(*) FROM zones) + (SELECT count(*) FROM activities) + (SELECT count(*) FROM animals)
                     + (SELECT count(*) FROM faqs) + (SELECT count(*) FROM group_bookings)""")).isGreaterThan(300);

        // Paid amounts match the successful payments of each order
        assertThat(count("""
                SELECT count(*) FROM orders o
                WHERE o.order_code LIKE 'ZPDEMO%'
                  AND o.paid_amount <> (SELECT coalesce(sum(p.amount), 0) FROM payments p
                                        WHERE p.order_id = o.id AND p.status = 'SUCCESS')""")).isZero();
        // Used entries match the gate scans
        assertThat(count("""
                SELECT count(*) FROM tickets t
                WHERE t.used_entries <> (SELECT coalesce(sum(c.people_count), 0) FROM check_ins c WHERE c.ticket_id = t.id)""")).isZero();

        String hash = jdbc.queryForObject("SELECT password_hash FROM users WHERE email = 'admin@zoopass.test'", String.class);
        assertThat(passwordEncoder.matches("Admin123!", hash)).isTrue();
        String customer = jdbc.queryForObject("SELECT password_hash FROM users WHERE email = 'khach07@zoopass.test'", String.class);
        assertThat(passwordEncoder.matches("Customer123!", customer)).isTrue();

        // Running the script again (e.g. by hand with psql) changes nothing
        jdbc.execute(demoScript());
        assertThat(count("SELECT count(*) FROM orders WHERE order_code LIKE 'ZPDEMO%'")).isEqualTo(56);
        assertThat(count("SELECT count(*) FROM promotions")).isEqualTo(4);
    }

    private static String demoScript() throws IOException {
        return new ClassPathResource("db/demo/R__demo_data.sql").getContentAsString(StandardCharsets.UTF_8);
    }

    private int count(String sql) {
        Integer n = jdbc.queryForObject(sql, Integer.class);
        return n == null ? 0 : n;
    }
}
