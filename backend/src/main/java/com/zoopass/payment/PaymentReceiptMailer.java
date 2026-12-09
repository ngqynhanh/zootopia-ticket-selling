package com.zoopass.payment;

import com.zoopass.notification.EmailService;
import com.zoopass.notification.EmailTemplates;
import com.zoopass.order.Order;
import com.zoopass.order.OrderRepository;
import com.zoopass.user.UserRepository;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Emails a receipt to the order's contact address once a payment (VNPay, or cash at the counter) has been
 * committed (never for a payment whose transaction rolls back).
 */
@Component
public class PaymentReceiptMailer {

    private static final ZoneId VIETNAM = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy");
    private static final Map<PaymentPurpose, String> PURPOSE_LABELS = Map.of(
            PaymentPurpose.FULL, "Thanh toán toàn bộ",
            PaymentPurpose.DEPOSIT, "Đặt cọc vé đoàn",
            PaymentPurpose.REMAINING, "Thanh toán phần còn lại");

    private final PaymentRepository payments;
    private final OrderRepository orders;
    private final UserRepository users;
    private final EmailService emailService;
    private final EmailTemplates templates;

    public PaymentReceiptMailer(PaymentRepository payments, OrderRepository orders, UserRepository users,
                                EmailService emailService, EmailTemplates templates) {
        this.payments = payments;
        this.orders = orders;
        this.users = users;
        this.emailService = emailService;
        this.templates = templates;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onPaymentSucceeded(PaymentSucceededEvent event) {
        Payment payment = payments.findById(event.paymentId()).orElse(null);
        Order order = orders.findById(event.orderId()).orElse(null);
        if (payment == null || order == null) {
            return;
        }
        String name = users.findById(order.getUserId()).map(u -> u.getFullName()).orElse("quý khách");
        BigDecimal remaining = order.getTotalAmount().subtract(order.getPaidAmount());
        String amount = vnd(payment.getAmount());
        String paidAt = payment.getPaidAt() == null ? "" : TIME.format(payment.getPaidAt().atZone(VIETNAM));
        String purpose = PURPOSE_LABELS.get(payment.getPurpose());
        boolean cash = payment.getMethod() == PaymentMethod.CASH;

        Map<String, Object> variables = new HashMap<>();
        variables.put("name", name);
        variables.put("orderCode", order.getOrderCode());
        variables.put("purpose", purpose);
        variables.put("amount", amount);
        variables.put("gatewayTxnNo", payment.getGatewayTxnNo());
        variables.put("paidAt", paidAt);
        variables.put("remaining", remaining.signum() > 0 ? vnd(remaining) : null);
        variables.put("cash", cash);

        String text = "Xin chào " + name + ",\n\n"
                + (cash ? "ZooPass đã nhận được thanh toán tiền mặt tại quầy cho đơn "
                        : "ZooPass đã nhận được thanh toán qua VNPay cho đơn ") + order.getOrderCode() + ".\n"
                + "- Khoản thanh toán: " + purpose + "\n"
                + "- Số tiền: " + amount + "\n"
                + (cash ? "" : "- Mã giao dịch VNPay: " + payment.getGatewayTxnNo() + "\n")
                + "- Thời gian: " + paidAt + "\n"
                + (remaining.signum() > 0
                        ? "\nSố tiền còn lại thanh toán tại quầy vào ngày tham quan: " + vnd(remaining) + "\n"
                        : cash ? "\nĐoàn tiếp tục dùng mã QR đã được gửi trước đó để vào cổng.\n"
                        : "\nVé điện tử (mã QR) sẽ được gửi trong email riêng.\n");
        emailService.sendHtml(order.getContactEmail(), "ZooPass - Biên nhận thanh toán đơn " + order.getOrderCode(),
                text, templates.render("payment-receipt", variables));
    }

    /** 120000 → "120.000 ₫". */
    static String vnd(BigDecimal amount) {
        NumberFormat format = NumberFormat.getIntegerInstance(Locale.forLanguageTag("vi-VN"));
        return format.format(amount) + " ₫";
    }
}
