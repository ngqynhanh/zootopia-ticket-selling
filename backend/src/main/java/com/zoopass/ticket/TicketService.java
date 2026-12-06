package com.zoopass.ticket;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.common.exception.BusinessRuleException;
import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.notification.EmailService;
import com.zoopass.setting.SystemSettingService;
import com.zoopass.ticket.OrderLookup.OrderInfo;
import com.zoopass.ticket.dto.TicketResponse;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Issues e-tickets. {@link #issueTickets(Long)} is the hook called by the order state machine
 * (week 3, task 3) when an order becomes PAID (individual) or CONFIRMED (group).
 *
 * <p>Rules (Saigon Zoo e-ticket policy): one QR per transaction, valid for
 * {@code ticket.validity_days} (30) days from issue, up to {@code ticket.max_people_per_scan} (4) people
 * per scan.
 */
@Service
public class TicketService {

    static final String ENTITY = "TICKET";
    private static final Logger log = LoggerFactory.getLogger(TicketService.class);
    private static final Set<String> TICKETABLE_STATUSES = Set.of("PAID", "CONFIRMED");
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final ZoneId VIETNAM = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DATE_TIME = DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy");
    private static final int EMAIL_QR_SIZE = 400;

    private final TicketRepository repository;
    private final OrderLookup orders;
    private final QrCodeService qrCodes;
    private final EmailService emailService;
    private final SystemSettingService settings;
    private final AuditLogService auditLog;
    private final Clock clock;

    public TicketService(TicketRepository repository, OrderLookup orders, QrCodeService qrCodes,
                         EmailService emailService, SystemSettingService settings, AuditLogService auditLog,
                         Clock clock) {
        this.repository = repository;
        this.orders = orders;
        this.qrCodes = qrCodes;
        this.emailService = emailService;
        this.settings = settings;
        this.auditLog = auditLog;
        this.clock = clock;
    }

    /**
     * Issues the e-ticket of a paid or confirmed order and emails its QR code once the transaction has
     * committed.
     *
     * <p>Idempotent: if the order already has a ticket, that ticket is returned and no second QR or email
     * is produced. This makes it safe for the state machine to call more than once. The order row is
     * locked while checking, so concurrent calls cannot create two tickets.
     *
     * @throws ResourceNotFoundException if the order does not exist
     * @throws BusinessRuleException     if the order is not PAID/CONFIRMED or admits nobody
     */
    @Transactional
    public TicketResponse issueTickets(Long orderId) {
        OrderInfo order = orders.findForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("đơn hàng", orderId));
        var existing = repository.findFirstByOrderIdAndStatusNot(orderId, TicketStatus.REVOKED);
        if (existing.isPresent()) {
            return toResponse(existing.get());
        }
        if (!TICKETABLE_STATUSES.contains(order.status())) {
            throw new BusinessRuleException("Chỉ phát vé cho đơn đã thanh toán hoặc đã xác nhận");
        }
        int entries = orders.entryCount(orderId);
        if (entries <= 0) {
            throw new BusinessRuleException("Đơn hàng không có vé vào cổng");
        }

        Instant now = clock.instant();
        Instant expiresAt = expiryOf(now, order.visitDate());
        Ticket ticket = repository.saveAndFlush(new Ticket(orderId, newToken(), order.holderName(), entries,
                order.visitDate(), now, expiresAt));

        Map<String, Object> audit = Map.of("orderId", orderId, "totalEntries", entries,
                "expiresAt", expiresAt.toString());
        afterCommit(() -> {
            // The audit log writes in its own transaction: only record what has really been committed.
            auditLog.record(AuditAction.TICKET_ISSUED, ENTITY, ticket.getId(), null, audit);
            sendTicketEmail(ticket, order);
        });
        return toResponse(ticket);
    }

    /** Emails the QR code of a ticket (used after issuing and when the customer asks again). */
    void sendTicketEmail(Ticket ticket, OrderInfo order) {
        byte[] qr = qrCodes.png(QrCodeService.contentFor(ticket.getQrToken()), EMAIL_QR_SIZE);
        int perScan = settings.getInt("ticket.max_people_per_scan");
        String body = "Xin chào " + order.holderName() + ",\n\n"
                + "Cảm ơn bạn đã đặt vé tại ZooPass. Vé điện tử của đơn " + order.orderCode()
                + " được đính kèm trong email này (file QR).\n\n"
                + "- Ngày tham quan: " + order.visitDate().format(DATE) + "\n"
                + "- Số lượt vào cổng: " + ticket.getTotalEntries() + " (tối đa " + perScan + " người mỗi lần quét)\n"
                + "- Hiệu lực đến: " + DATE_TIME.format(ticket.getExpiresAt().atZone(VIETNAM)) + "\n\n"
                + "Mỗi mã QR dùng cho một giao dịch và hết hiệu lực khi đã dùng hết lượt vào. "
                + "Vé mua online không hoàn tiền và không tách vé. Bạn có thể chuyển tiếp email này để tặng vé.\n\n"
                + "Hẹn gặp bạn tại Thảo Cầm Viên!";
        emailService.send(order.contactEmail(), "ZooPass - Vé điện tử đơn " + order.orderCode(), body,
                List.of(new EmailService.Attachment("ZooPass-" + order.orderCode() + ".png", "image/png", qr)));
    }

    /**
     * {@code ticket.validity_days} after issue, but never before the end of the visit day (zoo time): an order
     * paid today for a visit 30 days ahead must still work all that day.
     */
    Instant expiryOf(Instant issuedAt, LocalDate visitDate) {
        Instant afterValidity = issuedAt.plus(Duration.ofDays(settings.getInt("ticket.validity_days")));
        Instant endOfVisitDay = visitDate.plusDays(1).atStartOfDay(VIETNAM).toInstant();
        return afterValidity.isAfter(endOfVisitDay) ? afterValidity : endOfVisitDay;
    }

    TicketResponse toResponse(Ticket ticket) {
        return TicketResponse.from(ticket, clock.instant(), settings.getInt("ticket.max_people_per_scan"));
    }

    /** 128 random bits, URL-safe: impossible to guess, so a QR cannot be forged from another one. */
    private static String newToken() {
        byte[] bytes = new byte[16];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /**
     * Runs {@code work} once the current transaction has committed (never for a ticket that could still roll
     * back), or right away without a transaction. The ticket is already saved by then, so a failure here
     * (mail, QR rendering, a missing setting) is logged rather than turning the caller's request into an error;
     * the customer can still ask for the email again.
     */
    private void afterCommit(Runnable work) {
        Runnable safe = () -> {
            try {
                work.run();
            } catch (RuntimeException ex) {
                log.error("Ticket issued, but the follow-up (audit log / e-mail) failed", ex);
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    safe.run();
                }
            });
        } else {
            safe.run();
        }
    }
}
