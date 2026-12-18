package com.zoopass.ticket;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Read-only access to orders for the ticket module, in plain SQL. The order entities belong to the
 * orders module (developed in parallel); this keeps the two modules independent.
 */
@Component
public class OrderLookup {

    /**
     * @param orderId      order id
     * @param orderCode    code shown to the customer, e.g. ZP2611001
     * @param ownerId      user who placed the order
     * @param status       order status, e.g. PAID
     * @param visitDate    planned visit date
     * @param contactEmail where the e-ticket is sent
     * @param holderName   name printed on the ticket (the account's full name)
     * @param balanceDue   total minus what has been paid (a confirmed group still owes its cash balance)
     */
    public record OrderInfo(Long orderId, String orderCode, Long ownerId, String status, LocalDate visitDate,
                            String contactEmail, String holderName, BigDecimal balanceDue) {
    }

    private final JdbcTemplate jdbc;

    public OrderLookup(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<OrderInfo> find(Long orderId) {
        return query(orderId, "");
    }

    /**
     * Same as {@link #find} but locks the order row ({@code FOR UPDATE}) until the transaction ends,
     * so two concurrent calls cannot both issue a ticket for the same order.
     */
    public Optional<OrderInfo> findForUpdate(Long orderId) {
        return query(orderId, " FOR UPDATE OF o");
    }

    /**
     * People admitted by the order: gate tickets and passes count {@code quantity × entries_per_unit}
     * (a ticket book admits 10); each combo place counts as one person. Train, tour and guide tickets
     * are services inside the zoo and do not add entries.
     */
    public int entryCount(Long orderId) {
        Integer entries = jdbc.queryForObject("""
                SELECT COALESCE(SUM(oi.quantity * COALESCE(tt.entries_per_unit, 1)), 0)
                FROM order_items oi
                LEFT JOIN ticket_types tt ON tt.id = oi.ticket_type_id
                WHERE oi.order_id = ?
                  AND (oi.combo_id IS NOT NULL OR tt.category IN ('GATE', 'PASS'))
                """, Integer.class, orderId);
        return entries == null ? 0 : entries;
    }

    /** Ids of every order placed by a user. */
    public List<Long> orderIdsOf(Long userId) {
        return jdbc.queryForList("SELECT id FROM orders WHERE user_id = ?", Long.class, userId);
    }

    private Optional<OrderInfo> query(Long orderId, String lockClause) {
        return jdbc.query("""
                        SELECT o.id, o.order_code, o.user_id, o.status, o.visit_date, o.contact_email, u.full_name,
                               o.total_amount - o.paid_amount
                        FROM orders o
                        JOIN users u ON u.id = o.user_id
                        WHERE o.id = ?""" + lockClause,
                (rs, row) -> new OrderInfo(rs.getLong(1), rs.getString(2), rs.getLong(3), rs.getString(4),
                        rs.getObject(5, LocalDate.class), rs.getString(6), rs.getString(7), rs.getBigDecimal(8)),
                orderId).stream().findFirst();
    }
}
