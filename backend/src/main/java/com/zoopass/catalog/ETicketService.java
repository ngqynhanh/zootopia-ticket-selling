package com.zoopass.catalog;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.catalog.dto.ScanRequest;
import com.zoopass.catalog.dto.TicketResponse;
import com.zoopass.common.entity.ETicket;
import com.zoopass.common.entity.Order;
import com.zoopass.common.exception.ConflictException;
import com.zoopass.common.exception.ResourceNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;

@Service
public class ETicketService {

    private static final int VALID_DAYS = 30;
    private static final int MAX_PER_SCAN = 4;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final ETicketRepository tickets;
    private final OrderRepository orders;
    private final AuditLogService auditLog;
    private final Clock clock;

    public ETicketService(ETicketRepository tickets, OrderRepository orders,
                          AuditLogService auditLog, Clock clock) {
        this.tickets = tickets; this.orders = orders; this.auditLog = auditLog; this.clock = clock;
    }

    /** Called by OrderService when an order reaches PAID. Safe to call twice. */
    @Transactional
    public void issue(Order order) {
        if (tickets.existsByOrderId(order.getId())) return;
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expires = Instant.now(clock).plus(VALID_DAYS, ChronoUnit.DAYS);
        ETicket ticket = tickets.save(new ETicket(order.getId(), token, expires, order.totalEntries()));
        auditLog.record(AuditAction.TICKET_ISSUED, "ORDER", order.getId(), null, TicketResponse.from(ticket));
    }

    @Transactional(readOnly = true)
    public ETicket getOwned(Long orderId, Long userId) {
        Order order = orders.findById(orderId)
                .filter(o -> o.getUserId().equals(userId))
                .orElseThrow(() -> new ResourceNotFoundException("đơn hàng", orderId));
        return tickets.findByOrderId(order.getId())
                .orElseThrow(() -> new ConflictException("Đơn chưa thanh toán nên chưa có vé"));
    }

    @Transactional
    public TicketResponse scan(ScanRequest request) {
        ETicket ticket = tickets.findByToken(request.token())
                .orElseThrow(() -> new ConflictException("Vé không hợp lệ"));
        if (Instant.now(clock).isAfter(ticket.getExpiresAt())) {
            throw new ConflictException("Vé đã hết hạn");
        }
        if (request.people() > MAX_PER_SCAN) {
            throw new ConflictException("Mỗi lượt quét tối đa " + MAX_PER_SCAN + " người");
        }
        if (request.people() > ticket.getEntriesRemaining()) {
            throw new ConflictException("Vé chỉ còn " + ticket.getEntriesRemaining() + " lượt vào");
        }
        TicketResponse before = TicketResponse.from(ticket);
        ticket.consume(request.people());
        TicketResponse after = TicketResponse.from(ticket);
        auditLog.record(AuditAction.TICKET_SCANNED, "ORDER", ticket.getOrderId(), before, after);
        return after;
    }
}