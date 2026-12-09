package com.zoopass.payment.dto;

import com.zoopass.payment.PaymentPurpose;
import java.math.BigDecimal;
import java.time.Instant;

/**
 * A VNPay payment link: the frontend redirects the browser to {@code paymentUrl}.
 *
 * @param expiresAt after this time VNPay refuses the link; ask for a new one
 */
public record VnPayLinkResponse(Long paymentId, String transactionRef, PaymentPurpose purpose, BigDecimal amount,
                                String paymentUrl, Instant expiresAt) {
}
