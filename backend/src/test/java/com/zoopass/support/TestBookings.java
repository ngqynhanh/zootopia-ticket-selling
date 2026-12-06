package com.zoopass.support;

import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Inserts orders and group bookings with plain SQL. The orders module (week 3, tasks 1–3) is developed
 * separately, so tests of other modules must not depend on its entities.
 */
public final class TestBookings {

    private final JdbcTemplate jdbc;

    public TestBookings(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Creates a GROUP order in the given status with a social-welfare group booking; returns the booking id. */
    public long groupBooking(long ownerId, String orderStatus) {
        long orderId = jdbc.queryForObject("""
                INSERT INTO orders (order_code, user_id, order_type, status, visit_date, contact_email, cancelled_at)
                VALUES (?, ?, 'GROUP', ?, CURRENT_DATE + 7, 'group@zoopass.test',
                        CASE WHEN ? = 'CANCELLED' THEN now() END)
                RETURNING id
                """, Long.class, "ZG" + (System.nanoTime() % 1_000_000_000L), ownerId, orderStatus, orderStatus);
        long policyId = jdbc.queryForObject(
                "SELECT id FROM group_policies WHERE group_category = 'SOCIAL_WELFARE'", Long.class);
        return jdbc.queryForObject("""
                INSERT INTO group_bookings (order_id, group_policy_id, organization_name, contact_name,
                                            contact_phone, total_visitors, verification_status)
                VALUES (?, ?, 'Mái ấm Hoa Hồng', 'Nguyễn Thị Lan', '0901234567', 25, 'PENDING')
                RETURNING id
                """, Long.class, orderId, policyId);
    }
}
