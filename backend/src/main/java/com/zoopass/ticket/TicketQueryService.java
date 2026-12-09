package com.zoopass.ticket;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.exception.ApiException;
import com.zoopass.common.exception.BusinessRuleException;
import com.zoopass.common.exception.ErrorCode;
import com.zoopass.common.exception.FieldValidationException;
import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.security.CurrentUser;
import com.zoopass.ticket.OrderLookup.OrderInfo;
import com.zoopass.ticket.dto.TicketResponse;
import com.zoopass.user.Role;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Customer and staff access to issued tickets: list, details, QR image and e-mail re-sending.
 * Customers see only tickets of their own orders; staff, managers and admins see all.
 */
@Service
public class TicketQueryService {

    static final Duration RESEND_COOLDOWN = Duration.ofMinutes(5);

    private final TicketRepository repository;
    private final OrderLookup orders;
    private final TicketService ticketService;
    private final QrCodeService qrCodes;
    private final AuditLogService auditLog;
    private final Clock clock;

    public TicketQueryService(TicketRepository repository, OrderLookup orders, TicketService ticketService,
                              QrCodeService qrCodes, AuditLogService auditLog, Clock clock) {
        this.repository = repository;
        this.orders = orders;
        this.ticketService = ticketService;
        this.qrCodes = qrCodes;
        this.auditLog = auditLog;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    /** The user's tickets; with {@code orderId}, only that order's (empty if the order is not theirs). */
    public PageResponse<TicketResponse> mine(CurrentUser user, TicketStatus status, Long orderId, Pageable pageable) {
        List<Long> orderIds = orders.orderIdsOf(user.id());
        if (orderId != null) {
            orderIds = orderIds.contains(orderId) ? List.of(orderId) : List.of();
        }
        if (orderIds.isEmpty()) {
            return PageResponse.of(Page.empty(pageable), ticketService::toResponse);
        }
        // Filter on the status the customer sees: an ACTIVE row past its expiry counts as EXPIRED.
        Instant now = clock.instant();
        Page<Ticket> page = status == null ? repository.findByOrderIdIn(orderIds, pageable)
                : switch (status) {
                    case ACTIVE -> repository.findUsable(orderIds, now, pageable);
                    case EXPIRED -> repository.findExpired(orderIds, now, pageable);
                    case USED, REVOKED -> repository.findByOrderIdInAndStatus(orderIds, status, pageable);
                };
        return PageResponse.of(page, ticketService::toResponse);
    }

    @Transactional(readOnly = true)
    public TicketResponse get(CurrentUser user, Long id) {
        Ticket ticket = find(id);
        checkCanView(user, ticket);
        return ticketService.toResponse(ticket);
    }

    /** PNG of the ticket's QR code. Revoked tickets have no usable QR. */
    @Transactional(readOnly = true)
    public byte[] qrPng(CurrentUser user, Long id, int size) {
        if (size < 100 || size > 1000) {
            throw new FieldValidationException("size", "Kích thước QR phải từ 100 đến 1000 pixel");
        }
        Ticket ticket = find(id);
        checkCanView(user, ticket);
        if (ticket.getStatus() == TicketStatus.REVOKED) {
            throw new BusinessRuleException("Vé đã bị huỷ");
        }
        return qrCodes.png(QrCodeService.contentFor(ticket.getQrToken()), size);
    }

    /**
     * Sends the e-ticket e-mail again to the order's contact address (owner only, active tickets), at most
     * once per {@link #RESEND_COOLDOWN} per ticket: the contact address is typed by the customer, so without
     * a limit the endpoint could flood someone else's inbox.
     */
    @Transactional
    public void resendEmail(CurrentUser user, Long id) {
        // Locked so two clicks at the same moment cannot both pass the cooldown check.
        Ticket ticket = repository.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("vé", id));
        OrderInfo order = order(ticket);
        if (!order.ownerId().equals(user.id())) {
            throw forbidden();
        }
        if (ticket.effectiveStatus(clock.instant()) != TicketStatus.ACTIVE) {
            throw new BusinessRuleException("Chỉ gửi lại được vé còn hiệu lực");
        }
        if (repository.countEmailResendsSince(id, clock.instant().minus(RESEND_COOLDOWN)) > 0) {
            throw new ApiException(ErrorCode.TOO_MANY_REQUESTS,
                    "Email vé vừa được gửi lại, vui lòng thử lại sau " + RESEND_COOLDOWN.toMinutes() + " phút");
        }
        ticketService.sendTicketEmail(ticket, order);
        auditLog.record(AuditAction.TICKET_EMAIL_RESENT, TicketService.ENTITY, id, null, null);
    }

    private void checkCanView(CurrentUser user, Ticket ticket) {
        if (user.hasAnyRole(Role.STAFF, Role.MANAGER, Role.ADMIN)) {
            return;
        }
        if (!order(ticket).ownerId().equals(user.id())) {
            throw forbidden();
        }
    }

    private OrderInfo order(Ticket ticket) {
        return orders.find(ticket.getOrderId())
                .orElseThrow(() -> new ResourceNotFoundException("đơn hàng", ticket.getOrderId()));
    }

    private Ticket find(Long id) {
        return repository.findById(id).orElseThrow(() -> new ResourceNotFoundException("vé", id));
    }

    private static ApiException forbidden() {
        return new ApiException(ErrorCode.FORBIDDEN, "Bạn không có quyền xem vé này");
    }
}
