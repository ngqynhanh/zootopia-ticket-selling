package com.zoopass.payment;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Read-only access to orders for the payment module, in plain SQL, so payments do not depend on the
 * orders module's entities.
 */
@Component
public class PaymentOrders {

    /**
     * @param depositAmount group deposit set when the group booking was approved (0 for individual orders)
     */
    public record OrderToPay(Long id, String orderCode, Long ownerId, String orderType, String status,
                             BigDecimal totalAmount, BigDecimal paidAmount, BigDecimal depositAmount,
                             Instant paymentDeadline) {
    }

    private final JdbcTemplate jdbc;

    public PaymentOrders(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<OrderToPay> find(Long orderId) {
        return jdbc.query("""
                        SELECT o.id, o.order_code, o.user_id, o.order_type, o.status, o.total_amount, o.paid_amount,
                               COALESCE(g.deposit_amount, 0), o.payment_deadline
                        FROM orders o
                        LEFT JOIN group_bookings g ON g.order_id = o.id
                        WHERE o.id = ?""",
                (rs, row) -> new OrderToPay(rs.getLong(1), rs.getString(2), rs.getLong(3), rs.getString(4),
                        rs.getString(5), rs.getBigDecimal(6), rs.getBigDecimal(7), rs.getBigDecimal(8),
                        toInstant(rs.getTimestamp(9))),
                orderId).stream().findFirst();
    }

    private static Instant toInstant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}
