package com.zoopass.payment;

import java.math.BigDecimal;

/**
 * Published (synchronously, inside the transaction that records the payment) when a gateway confirms a
 * payment. The orders module listens to it to add {@code amount} to the order's paid amount and move the
 * order on (PENDING_PAYMENT → PAID, AWAITING_DEPOSIT → CONFIRMED). If a listener fails, the payment is
 * not recorded either and the gateway retries.
 */
public record PaymentSucceededEvent(Long paymentId, Long orderId, PaymentPurpose purpose, BigDecimal amount) {
}
