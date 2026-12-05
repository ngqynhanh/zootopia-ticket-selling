package com.zoopass;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zoopass.support.IntegrationTest;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/**
 * Checks the Flyway schema against the course requirements and that key
 * business rules are enforced by the database itself.
 * Each test runs in a transaction that is rolled back, so tests do not affect each other.
 */
@IntegrationTest
@Transactional
class SchemaMigrationTest {

    private static final List<String> JUNCTION_TABLES = List.of("combo_zones", "user_promotions", "user_saved_activities");

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void schemaMeetsSizeRequirements() {
        List<String> tables = jdbc.queryForList("""
                SELECT table_name FROM information_schema.tables
                WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
                  AND table_name <> 'flyway_schema_history'
                """, String.class);
        assertThat(tables).containsAll(JUNCTION_TABLES);
        assertThat(tables.size() - JUNCTION_TABLES.size()).as("non-junction tables").isGreaterThanOrEqualTo(8);

        Integer columns = jdbc.queryForObject("""
                SELECT count(*) FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name <> 'flyway_schema_history'
                """, Integer.class);
        assertThat(columns).as("total columns").isGreaterThanOrEqualTo(50);
    }

    @Test
    void everyForeignKeyIsIndexed() {
        // Foreign keys whose columns are not the leading columns of any index.
        List<String> unindexed = jdbc.queryForList("""
                SELECT c.conrelid::regclass || '.' || c.conname
                FROM pg_constraint c
                WHERE c.contype = 'f'
                  AND NOT EXISTS (
                      SELECT 1 FROM pg_index i
                      WHERE i.indrelid = c.conrelid
                        AND (i.indkey::int2[])[0:cardinality(c.conkey) - 1] = c.conkey)
                  -- audit columns (created_by / updated_by) are never used in WHERE/JOIN
                  AND NOT EXISTS (
                      SELECT 1 FROM pg_attribute a
                      WHERE a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
                        AND a.attname IN ('created_by', 'updated_by'))
                """, String.class);
        assertThat(unindexed).isEmpty();
    }

    @Test
    void referenceDataIsLoaded() {
        assertThat(jdbc.queryForObject("SELECT count(*) FROM ticket_types", Integer.class)).isGreaterThanOrEqualTo(13);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM group_policies", Integer.class)).isEqualTo(4);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM combos", Integer.class)).isGreaterThanOrEqualTo(11);
        assertThat(jdbc.queryForObject(
                "SELECT setting_value FROM system_settings WHERE setting_key = 'group.min_size'", String.class))
                .isEqualTo("10");
    }

    @Test
    void tokensAreStoredOnlyAsUniqueHashes() {
        long userId = insertUser("token-owner@example.com");
        jdbc.update("""
                INSERT INTO user_tokens (user_id, token_hash, purpose, expires_at)
                VALUES (?, 'abc', 'REFRESH', now() + interval '1 day')
                """, userId);
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO user_tokens (user_id, token_hash, purpose, expires_at)
                VALUES (?, 'abc', 'REFRESH', now() + interval '1 day')
                """, userId))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void orderItemMustReferenceExactlyOneProduct() {
        long orderId = insertOrder();
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO order_items (order_id, quantity, unit_price, line_total)
                VALUES (?, 1, 60000, 60000)
                """, orderId))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_order_items_product");
    }

    @Test
    void groupBookingNeedsAtLeastTenVisitors() {
        long orderId = insertOrder();
        long policyId = insertGroupPolicy();
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO group_bookings (order_id, group_policy_id, organization_name, contact_name,
                                            contact_phone, total_visitors)
                VALUES (?, ?, 'Trường THCS Lê Lợi', 'Nguyễn Văn A', '0901234567', 9)
                """, orderId, policyId))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_group_bookings_visitors");
    }

    @Test
    void oneGuideServesAtMostFiftyVisitors() {
        long orderId = insertOrder();
        long policyId = insertGroupPolicy();
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO group_bookings (order_id, group_policy_id, organization_name, contact_name,
                                            contact_phone, total_visitors, guide_count, guide_language)
                VALUES (?, ?, 'Trường THCS Lê Lợi', 'Nguyễn Văn A', '0901234567', 51, 1, 'VI')
                """, orderId, policyId))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_group_bookings_guides");
    }

    @Test
    void orderTotalMustEqualSubtotalMinusDiscount() {
        long userId = insertUser("total-check@example.com");
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO orders (order_code, user_id, order_type, status, visit_date, contact_email,
                                    subtotal, discount_amount, total_amount)
                VALUES ('ZP-TOTAL', ?, 'INDIVIDUAL', 'PENDING_PAYMENT', CURRENT_DATE + 1, 'a@example.com',
                        120000, 10000, 120000)
                """, userId))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_orders_amounts");
    }

    @Test
    void emailIsUniqueIgnoringCase() {
        insertUser("visitor@example.com");
        assertThatThrownBy(() -> insertUser("Visitor@Example.com"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("uq_users_email");
    }

    @Test
    void deletingAnOrderCascadesToItsItems() {
        long orderId = insertOrder();
        long ticketTypeId = insertTicketType("TEST_ADULT", 60000);
        jdbc.update("""
                INSERT INTO order_items (order_id, ticket_type_id, quantity, unit_price, line_total)
                VALUES (?, ?, 2, 60000, 120000)
                """, orderId, ticketTypeId);

        jdbc.update("DELETE FROM orders WHERE id = ?", orderId);

        assertThat(jdbc.queryForObject("SELECT count(*) FROM order_items WHERE order_id = ?", Integer.class, orderId))
                .isZero();
    }

    @Test
    void ticketTypeInUseCannotBeHardDeleted() {
        long orderId = insertOrder();
        long ticketTypeId = insertTicketType("TEST_CHILD", 40000);
        jdbc.update("""
                INSERT INTO order_items (order_id, ticket_type_id, quantity, unit_price, line_total)
                VALUES (?, ?, 1, 40000, 40000)
                """, orderId, ticketTypeId);

        assertThatThrownBy(() -> jdbc.update("DELETE FROM ticket_types WHERE id = ?", ticketTypeId))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void updatedAtTriggerRefreshesTimestamp() {
        long ticketTypeId = insertTicketType("TEST_ADULT", 60000);
        jdbc.update("UPDATE ticket_types SET updated_at = now() - interval '1 day' WHERE id = ?", ticketTypeId);
        jdbc.update("UPDATE ticket_types SET price = 65000 WHERE id = ?", ticketTypeId);
        Boolean refreshed = jdbc.queryForObject(
                "SELECT updated_at > now() - interval '1 minute' FROM ticket_types WHERE id = ?",
                Boolean.class, ticketTypeId);
        assertThat(refreshed).isTrue();
    }

    @Test
    void oneScanAdmitsAtMostFourPeople() {
        long ticketId = insertTicket();
        jdbc.update("INSERT INTO check_ins (ticket_id, people_count, gate) VALUES (?, 4, 'NBK_MAIN')", ticketId);
        assertThatThrownBy(() -> jdbc.update(
                "INSERT INTO check_ins (ticket_id, people_count, gate) VALUES (?, 5, 'NBK_MAIN')", ticketId))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_check_ins_people");
    }

    @Test
    void checkInsHappenAtKnownGates() {
        long ticketId = insertTicket();
        assertThatThrownBy(() -> jdbc.update(
                "INSERT INTO check_ins (ticket_id, people_count, gate) VALUES (?, 1, 'GATE_Z')", ticketId))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_check_ins_gate");
    }

    @Test
    void faqFullTextSearchMatchesQuestionAndAnswer() {
        jdbc.update("""
                INSERT INTO faqs (category, question, answer)
                VALUES ('DIRECTION', 'Gửi xe ở đâu?', 'Xe máy gửi tại cổng chính Nguyễn Bỉnh Khiêm')
                """);
        Integer byQuestion = jdbc.queryForObject("""
                SELECT count(*) FROM faqs WHERE search_vector @@ plainto_tsquery('simple', 'gửi xe')
                """, Integer.class);
        Integer byAnswer = jdbc.queryForObject("""
                SELECT count(*) FROM faqs WHERE search_vector @@ plainto_tsquery('simple', 'nguyễn bỉnh khiêm')
                """, Integer.class);
        assertThat(byQuestion).isEqualTo(1);
        assertThat(byAnswer).isEqualTo(1);
    }

    @Test
    void animalsUseIucnCategories() {
        long zoneId = insertZone();
        jdbc.update("INSERT INTO animals (zone_id, common_name, conservation_status) VALUES (?, 'Hổ Đông Dương', 'EN')",
                zoneId);
        assertThatThrownBy(() -> jdbc.update(
                "INSERT INTO animals (zone_id, common_name, conservation_status) VALUES (?, 'Hổ', 'XX')", zoneId))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_animals_iucn");
    }

    @Test
    void readNotificationNeedsReadTime() {
        long userId = insertUser("notify-" + System.nanoTime() + "@zoopass.test");
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO notifications (user_id, type, title, is_read) VALUES (?, 'TICKET', 'Vé đã sẵn sàng', TRUE)
                """, userId))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_notifications_read");
    }

    @Test
    void anActivityIsSavedOncePerUserAndDay() {
        long userId = insertUser("plan-" + System.nanoTime() + "@zoopass.test");
        long activityId = jdbc.queryForObject("""
                INSERT INTO activities (zone_id, title, activity_type, start_time, end_time)
                VALUES (?, 'Cho hổ ăn', 'FEEDING', '09:00', '09:30') RETURNING id
                """, Long.class, insertZone());
        String insert = "INSERT INTO user_saved_activities (user_id, activity_id, plan_date) VALUES (?, ?, CURRENT_DATE)";
        jdbc.update(insert, userId, activityId);
        assertThatThrownBy(() -> jdbc.update(insert, userId, activityId))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private long insertZone() {
        return jdbc.queryForObject("INSERT INTO zones (code, name) VALUES (?, 'Khu thú dữ') RETURNING id",
                Long.class, "ZONE_" + System.nanoTime());
    }

    private long insertTicket() {
        return jdbc.queryForObject("""
                INSERT INTO tickets (order_id, qr_token, total_entries, valid_from, expires_at)
                VALUES (?, ?, 10, CURRENT_DATE, now() + interval '30 days')
                RETURNING id
                """, Long.class, insertOrder(), "token-" + System.nanoTime());
    }

    private long insertUser(String email) {
        return jdbc.queryForObject("""
                INSERT INTO users (email, password_hash, full_name) VALUES (?, 'hash', 'Test User') RETURNING id
                """, Long.class, email);
    }

    private long insertTicketType(String code, int price) {
        return jdbc.queryForObject("""
                INSERT INTO ticket_types (code, name, category, price) VALUES (?, ?, 'GATE', ?) RETURNING id
                """, Long.class, code, code, price);
    }

    private long insertGroupPolicy() {
        // Reference data (V3) already contains one policy per category.
        return jdbc.queryForObject("SELECT id FROM group_policies WHERE group_category = 'STANDARD'", Long.class);
    }

    private long insertOrder() {
        long userId = insertUser("buyer-" + System.nanoTime() + "@example.com");
        return jdbc.queryForObject("""
                INSERT INTO orders (order_code, user_id, order_type, status, visit_date, contact_email)
                VALUES (?, ?, 'INDIVIDUAL', 'PENDING_PAYMENT', CURRENT_DATE + 1, 'buyer@example.com')
                RETURNING id
                """, Long.class, "ZP" + (System.nanoTime() % 1_000_000_000L), userId);
    }
}
