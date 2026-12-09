package com.zoopass.payment;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Records the balance of a group order paid in cash at the counter on the visit day. The payment is stored
 * like a gateway payment (method CASH, signed by the staff member who took the money), so it shows in the
 * order's payments and in the revenue report, and {@link PaymentSucceededEvent} moves the order to PAID and
 * emails the receipt.
 */
@Service
public class CashPaymentService {

    static final String AUDIT_ENTITY = "PAYMENT";

    private final PaymentRepository payments;
    private final AuditLogService auditLog;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    public CashPaymentService(PaymentRepository payments, AuditLogService auditLog, ApplicationEventPublisher events,
                              Clock clock) {
        this.payments = payments;
        this.auditLog = auditLog;
        this.events = events;
        this.clock = clock;
    }

    /** The caller has locked the order and checked that {@code amount} is what is still due. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Payment recordRemaining(Long orderId, String orderCode, BigDecimal amount, Long staffId) {
        Instant now = clock.instant();
        String ref = orderCode + "-CASH-" + Long.toString(now.toEpochMilli(), 36).toUpperCase();
        Payment payment = new Payment(orderId, amount, PaymentMethod.CASH, PaymentPurpose.REMAINING, ref);
        payment.receiveCash(staffId, now);
        payments.saveAndFlush(payment);
        auditLog.record(AuditAction.PAYMENT_SUCCEEDED, AUDIT_ENTITY, payment.getId(), null,
                Map.of("orderId", orderId, "method", PaymentMethod.CASH.name(), "purpose",
                        PaymentPurpose.REMAINING.name(), "amount", amount, "receivedBy", staffId));
        events.publishEvent(new PaymentSucceededEvent(payment.getId(), orderId, PaymentPurpose.REMAINING, amount));
        return payment;
    }
}
