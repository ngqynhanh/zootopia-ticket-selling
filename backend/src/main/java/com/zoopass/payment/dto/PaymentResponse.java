package com.zoopass.payment.dto;

import com.zoopass.payment.Payment;
import com.zoopass.payment.PaymentMethod;
import com.zoopass.payment.PaymentPurpose;
import com.zoopass.payment.PaymentStatus;
import java.math.BigDecimal;
import java.time.Instant;

/** A payment attempt as returned by the API. */
public record PaymentResponse(
        Long id,
        Long orderId,
        BigDecimal amount,
        PaymentMethod method,
        PaymentPurpose purpose,
        PaymentStatus status,
        String transactionRef,
        String gatewayTxnNo,
        Instant paidAt,
        Instant createdAt) {

    public static PaymentResponse from(Payment payment) {
        return new PaymentResponse(payment.getId(), payment.getOrderId(), payment.getAmount(), payment.getMethod(),
                payment.getPurpose(), payment.getStatus(), payment.getTransactionRef(), payment.getGatewayTxnNo(),
                payment.getPaidAt(), payment.getCreatedAt());
    }
}
