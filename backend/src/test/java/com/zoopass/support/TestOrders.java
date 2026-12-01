package com.zoopass.support;

import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Inserts orders and order items with plain SQL, independent of the orders module's entities
 * (developed in parallel in week 3).
 */
public final class TestOrders {

    private final JdbcTemplate jdbc;

    public TestOrders(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** An INDIVIDUAL order for a visit in 3 days; returns its id. */
    public long order(long ownerId, String status, String contactEmail) {
        return jdbc.queryForObject("""
                INSERT INTO orders (order_code, user_id, order_type, status, visit_date, contact_email)
                VALUES (?, ?, 'INDIVIDUAL', ?, CURRENT_DATE + 3, ?)
                RETURNING id
                """, Long.class, "ZP" + (System.nanoTime() % 1_000_000_000L), ownerId, status, contactEmail);
    }

    /** Adds a line for a reference ticket type, e.g. GATE_ADULT. */
    public TestOrders ticket(long orderId, String ticketTypeCode, int quantity) {
        jdbc.update("""
                INSERT INTO order_items (order_id, ticket_type_id, quantity, unit_price, line_total)
                SELECT ?, id, ?, price, price * ? FROM ticket_types WHERE code = ?
                """, orderId, quantity, quantity, ticketTypeCode);
        return this;
    }

    /** Adds a line for a reference combo, e.g. COMBO_08. */
    public TestOrders combo(long orderId, String comboCode, int quantity) {
        jdbc.update("""
                INSERT INTO order_items (order_id, combo_id, quantity, unit_price, line_total)
                SELECT ?, id, ?, price, price * ? FROM combos WHERE code = ?
                """, orderId, quantity, quantity, comboCode);
        return this;
    }

    public void setStatus(long orderId, String status) {
        jdbc.update("UPDATE orders SET status = ? WHERE id = ?", status, orderId);
    }
}
