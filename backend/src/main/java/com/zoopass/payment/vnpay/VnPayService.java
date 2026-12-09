package com.zoopass.payment.vnpay;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.common.exception.ApiException;
import com.zoopass.common.exception.BusinessRuleException;
import com.zoopass.common.exception.ErrorCode;
import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.payment.Payment;
import com.zoopass.payment.PaymentMethod;
import com.zoopass.payment.PaymentOrders;
import com.zoopass.payment.PaymentOrders.OrderToPay;
import com.zoopass.payment.PaymentPurpose;
import com.zoopass.payment.PaymentRepository;
import com.zoopass.payment.PaymentStatus;
import com.zoopass.payment.PaymentSucceededEvent;
import com.zoopass.payment.dto.VnPayLinkResponse;
import com.zoopass.security.CurrentUser;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * VNPay (sandbox) payments, API version 2.1.0.
 *
 * <ol>
 *   <li>The customer asks for a link: a PENDING payment is stored and a signed VNPay URL returned.</li>
 *   <li>After paying, VNPay calls the IPN URL (server to server) and redirects the browser to the return
 *       URL. Both carry the same signed result and are handled by {@link #handleCallback}, which is
 *       idempotent: whichever arrives first settles the payment. (On localhost VNPay cannot reach the IPN
 *       URL, so the return URL does the work there.)</li>
 *   <li>A successful payment publishes {@link PaymentSucceededEvent}; the orders module's
 *       {@code OrderPaymentListener} adds it to the order and moves the order on.</li>
 * </ol>
 */
@Service
public class VnPayService {

    static final String AUDIT_ENTITY = "PAYMENT";
    private static final Logger log = LoggerFactory.getLogger(VnPayService.class);
    private static final ZoneId VIETNAM = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter VNP_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");
    /** VNPay code for "customer cancelled the transaction". */
    private static final String CUSTOMER_CANCELLED = "24";

    private final VnPayProperties properties;
    private final PaymentRepository payments;
    private final PaymentOrders orders;
    private final ApplicationEventPublisher events;
    private final AuditLogService auditLog;
    private final Clock clock;

    public VnPayService(VnPayProperties properties, PaymentRepository payments, PaymentOrders orders,
                        ApplicationEventPublisher events, AuditLogService auditLog, Clock clock) {
        this.properties = properties;
        this.payments = payments;
        this.orders = orders;
        this.events = events;
        this.auditLog = auditLog;
        this.clock = clock;
    }

    /**
     * Creates a VNPay link for what the order owes now: the full amount (PENDING_PAYMENT), the group deposit
     * (APPROVED / AWAITING_DEPOSIT) or the rest of a group order (CONFIRMED but not fully paid).
     */
    @Transactional
    public VnPayLinkResponse createLink(CurrentUser user, Long orderId, String clientIp) {
        if (!properties.configured()) {
            throw new BusinessRuleException("Cổng VNPay chưa được cấu hình (VNPAY_TMN_CODE, VNPAY_HASH_SECRET)");
        }
        OrderToPay order = orders.find(orderId).orElseThrow(() -> new ResourceNotFoundException("đơn hàng", orderId));
        if (!order.ownerId().equals(user.id())) {
            throw new ApiException(ErrorCode.FORBIDDEN, "Bạn không có quyền thanh toán đơn này");
        }
        Instant now = clock.instant();
        if (order.paymentDeadline() != null && !now.isBefore(order.paymentDeadline())) {
            throw new BusinessRuleException("Đơn hàng đã quá hạn thanh toán");
        }
        PaymentPurpose purpose = purposeOf(order);
        BigDecimal amount = amountDue(order, purpose);
        if (amount.signum() <= 0) {
            throw new BusinessRuleException("Đơn hàng không còn khoản nào cần thanh toán");
        }

        String txnRef = order.orderCode() + "-" + Long.toString(now.toEpochMilli(), 36).toUpperCase();
        Payment payment = payments.saveAndFlush(new Payment(orderId, amount, PaymentMethod.VNPAY, purpose, txnRef));

        Instant expiresAt = now.plus(properties.expireAfter());
        if (order.paymentDeadline() != null && order.paymentDeadline().isBefore(expiresAt)) {
            expiresAt = order.paymentDeadline();
        }
        Map<String, String> fields = new LinkedHashMap<>();
        fields.put("vnp_Version", "2.1.0");
        fields.put("vnp_Command", "pay");
        fields.put("vnp_TmnCode", properties.tmnCode());
        fields.put("vnp_Amount", toVnpAmount(amount));
        fields.put("vnp_CurrCode", "VND");
        fields.put("vnp_TxnRef", txnRef);
        // VNPay asks for an unaccented description.
        fields.put("vnp_OrderInfo", "Thanh toan don hang " + order.orderCode());
        fields.put("vnp_OrderType", "other");
        fields.put("vnp_Locale", "vn");
        fields.put("vnp_ReturnUrl", properties.returnUrl());
        fields.put("vnp_IpAddr", clientIp == null || clientIp.isBlank() ? "127.0.0.1" : clientIp);
        fields.put("vnp_CreateDate", VNP_TIME.format(now.atZone(VIETNAM)));
        fields.put("vnp_ExpireDate", VNP_TIME.format(expiresAt.atZone(VIETNAM)));

        auditLog.record(AuditAction.PAYMENT_STARTED, AUDIT_ENTITY, payment.getId(), null,
                Map.of("orderId", orderId, "purpose", purpose.name(), "amount", amount, "transactionRef", txnRef));
        return new VnPayLinkResponse(payment.getId(), txnRef, purpose, amount,
                VnPaySigner.paymentUrl(properties.payUrl(), fields, properties.hashSecret()), expiresAt);
    }

    /**
     * Settles a payment from VNPay's signed answer (IPN or browser return). Safe to call more than once for
     * the same transaction: only the first call changes anything.
     */
    @Transactional
    public VnPayResult handleCallback(Map<String, String> params) {
        if (!properties.configured() || !VnPaySigner.isValid(params, properties.hashSecret())
                || !properties.tmnCode().equals(params.get("vnp_TmnCode"))) {
            log.warn("VNPay callback with an invalid signature, txnRef={}", params.get("vnp_TxnRef"));
            return VnPayResult.invalidSignature();
        }
        String txnRef = params.get("vnp_TxnRef");
        Payment payment = txnRef == null ? null : payments.findByTransactionRefForUpdate(txnRef).orElse(null);
        if (payment == null) {
            return VnPayResult.notFound();
        }
        if (!toVnpAmount(payment.getAmount()).equals(params.get("vnp_Amount"))) {
            log.warn("VNPay amount mismatch for {}: expected {}, got {}", txnRef,
                    toVnpAmount(payment.getAmount()), params.get("vnp_Amount"));
            return new VnPayResult("04", "Invalid amount", payment.getOrderId(), false);
        }
        if (payment.getStatus() != PaymentStatus.PENDING) {
            return new VnPayResult("02", "Order already confirmed", payment.getOrderId(),
                    payment.getStatus() == PaymentStatus.SUCCESS);
        }

        Map<String, String> response = new TreeMap<>(params);
        response.remove(VnPaySigner.SECURE_HASH);
        response.remove(VnPaySigner.SECURE_HASH_TYPE);
        String txnNo = params.get("vnp_TransactionNo");
        String responseCode = params.get("vnp_ResponseCode");
        boolean success = "00".equals(responseCode) && "00".equals(params.get("vnp_TransactionStatus"));
        if (success) {
            payment.succeed(txnNo, response, clock.instant());
            payments.saveAndFlush(payment);
            auditLog.record(AuditAction.PAYMENT_SUCCEEDED, AUDIT_ENTITY, payment.getId(),
                    Map.of("status", PaymentStatus.PENDING.name()),
                    Map.of("status", PaymentStatus.SUCCESS.name(), "gatewayTxnNo", String.valueOf(txnNo)));
            events.publishEvent(new PaymentSucceededEvent(payment.getId(), payment.getOrderId(),
                    payment.getPurpose(), payment.getAmount()));
        } else {
            PaymentStatus status = CUSTOMER_CANCELLED.equals(responseCode) ? PaymentStatus.CANCELLED
                    : PaymentStatus.FAILED;
            payment.fail(status, txnNo, response);
            payments.saveAndFlush(payment);
            auditLog.record(AuditAction.PAYMENT_FAILED, AUDIT_ENTITY, payment.getId(),
                    Map.of("status", PaymentStatus.PENDING.name()),
                    Map.of("status", status.name(), "responseCode", String.valueOf(responseCode)));
        }
        return new VnPayResult("00", "Confirm Success", payment.getOrderId(), success);
    }

    private static PaymentPurpose purposeOf(OrderToPay order) {
        return switch (order.status()) {
            case "PENDING_PAYMENT" -> PaymentPurpose.FULL;
            case "APPROVED", "AWAITING_DEPOSIT" -> PaymentPurpose.DEPOSIT;
            case "CONFIRMED" -> throw new BusinessRuleException(
                    "Phần còn lại của đơn đoàn được thanh toán tại quầy vào ngày tham quan");
            default -> throw new BusinessRuleException("Đơn hàng ở trạng thái " + order.status()
                    + " không thể thanh toán");
        };
    }

    private static BigDecimal amountDue(OrderToPay order, PaymentPurpose purpose) {
        BigDecimal target = purpose == PaymentPurpose.DEPOSIT ? order.depositAmount() : order.totalAmount();
        return target.subtract(order.paidAmount());
    }

    /** VNPay amounts are in VND × 100, without decimals. */
    static String toVnpAmount(BigDecimal amount) {
        return amount.movePointRight(2).setScale(0, RoundingMode.HALF_UP).toPlainString();
    }
}
