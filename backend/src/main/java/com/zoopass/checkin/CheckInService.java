package com.zoopass.checkin;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.checkin.dto.CheckInRequests.ScanRequest;
import com.zoopass.checkin.dto.CheckInResponse;
import com.zoopass.checkin.dto.GateTicketView;
import com.zoopass.checkin.dto.ScanResult;
import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.exception.ApiException;
import com.zoopass.common.exception.BusinessRuleException;
import com.zoopass.common.exception.ErrorCode;
import com.zoopass.common.exception.FieldValidationException;
import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.security.CurrentUser;
import com.zoopass.setting.SystemSettingService;
import com.zoopass.ticket.OrderLookup;
import com.zoopass.ticket.OrderLookup.OrderInfo;
import com.zoopass.ticket.QrCodeService;
import com.zoopass.ticket.Ticket;
import com.zoopass.ticket.TicketRepository;
import com.zoopass.ticket.TicketStatus;
import com.zoopass.user.Role;
import jakarta.persistence.criteria.Predicate;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Gate check-in: staff scan a ticket's QR, see whether it is valid, and admit up to
 * {@code ticket.max_people_per_scan} (4) people per scan. Every scan is stored in {@code check_ins} and
 * written to the audit log.
 *
 * <p>Staff may type the order code instead of scanning (no camera, damaged QR). Order codes are not secret, so
 * the gate still checks the visitor in person, as with a scanned QR.
 *
 * <p>A ticket admits people while it is ACTIVE, not expired, the visit date has come (Vietnam time), its
 * order is still paid/confirmed with nothing left to pay (a group pays its cash balance at the counter first)
 * and it has entries left. When the last entry is used it becomes USED.
 */
@Service
public class CheckInService {

    static final String AUDIT_ENTITY = "TICKET";
    private static final Set<String> ADMITTING_ORDER_STATUSES = Set.of("PAID", "CONFIRMED", "COMPLETED");
    private static final ZoneId VIETNAM = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final CheckInRepository checkIns;
    private final TicketRepository tickets;
    private final OrderLookup orders;
    private final SystemSettingService settings;
    private final AuditLogService auditLog;
    private final Clock clock;

    public CheckInService(CheckInRepository checkIns, TicketRepository tickets, OrderLookup orders,
                          SystemSettingService settings, AuditLogService auditLog, Clock clock) {
        this.checkIns = checkIns;
        this.tickets = tickets;
        this.orders = orders;
        this.settings = settings;
        this.auditLog = auditLog;
        this.clock = clock;
    }

    /** Shows a scanned ticket and whether it can be used now, without using any entry. */
    @Transactional(readOnly = true)
    public GateTicketView lookup(String code) {
        String token = tokenOf(code);
        Ticket ticket = tickets.findByQrToken(token)
                .or(() -> tickets.findByOrderCode(token))
                .orElseThrow(CheckInService::unknownCode);
        return view(ticket, order(ticket));
    }

    /**
     * Admits {@code request.people()} visitors. The ticket row is locked, so two gates scanning the same
     * QR at the same moment cannot both spend its last entries.
     *
     * @throws ApiException          if the code is not a ZooPass ticket (404)
     * @throws BusinessRuleException     if the ticket cannot admit that many people now
     */
    @Transactional
    public ScanResult scan(CurrentUser staff, ScanRequest request) {
        int people = request.people();
        int perScan = maxPeoplePerScan();
        if (people > perScan) {
            throw new FieldValidationException("people", "Tối đa " + perScan + " người mỗi lần quét");
        }
        String token = tokenOf(request.code());
        Ticket ticket = tickets.findByQrTokenForUpdate(token)
                .or(() -> tickets.findByOrderCodeForUpdate(token))
                .orElseThrow(CheckInService::unknownCode);
        OrderInfo order = order(ticket);
        String refusal = refusal(ticket, order);
        if (refusal != null) {
            throw new BusinessRuleException(refusal);
        }
        if (people > ticket.remainingEntries()) {
            throw new BusinessRuleException("Vé chỉ còn " + ticket.remainingEntries() + " lượt vào");
        }

        Instant now = clock.instant();
        int usedBefore = ticket.getUsedEntries();
        ticket.admit(people);
        CheckIn checkIn = checkIns.saveAndFlush(new CheckIn(ticket.getId(), staff.id(), people, request.gate(), now));
        tickets.saveAndFlush(ticket);

        auditLog.record(AuditAction.TICKET_CHECKED_IN, AUDIT_ENTITY, ticket.getId(),
                Map.of("usedEntries", usedBefore),
                Map.of("usedEntries", ticket.getUsedEntries(), "people", people, "gate", request.gate().name(),
                        "checkInId", checkIn.getId()));
        return new ScanResult(CheckInResponse.from(checkIn), view(ticket, order));
    }

    /** Scans of one ticket, newest first: for its owner or for staff. */
    @Transactional(readOnly = true)
    public List<CheckInResponse> history(CurrentUser user, Long ticketId) {
        Ticket ticket = tickets.findById(ticketId).orElseThrow(() -> new ResourceNotFoundException("vé", ticketId));
        if (!isStaff(user) && !order(ticket).ownerId().equals(user.id())) {
            throw new ApiException(ErrorCode.FORBIDDEN, "Bạn không có quyền xem vé này");
        }
        return checkIns.findByTicketIdOrderByScannedAtDesc(ticketId).stream().map(CheckInResponse::from).toList();
    }

    /**
     * Scans for staff reports. Dates are Vietnam calendar days, both inclusive.
     *
     * @param from first day, or null for no lower bound
     * @param to   last day, or null for no upper bound
     */
    @Transactional(readOnly = true)
    public PageResponse<CheckInResponse> search(Gate gate, Long staffId, Long ticketId, LocalDate from, LocalDate to,
                                                Pageable pageable) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new FieldValidationException("from", "Ngày bắt đầu phải trước ngày kết thúc");
        }
        Specification<CheckIn> spec = (root, query, cb) -> {
            List<Predicate> where = new ArrayList<>();
            if (gate != null) {
                where.add(cb.equal(root.get("gate"), gate));
            }
            if (staffId != null) {
                where.add(cb.equal(root.get("staffId"), staffId));
            }
            if (ticketId != null) {
                where.add(cb.equal(root.get("ticketId"), ticketId));
            }
            if (from != null) {
                where.add(cb.greaterThanOrEqualTo(root.get("scannedAt"), from.atStartOfDay(VIETNAM).toInstant()));
            }
            if (to != null) {
                where.add(cb.lessThan(root.get("scannedAt"), to.plusDays(1).atStartOfDay(VIETNAM).toInstant()));
            }
            return cb.and(where.toArray(Predicate[]::new));
        };
        return PageResponse.of(checkIns.findAll(spec, pageable), CheckInResponse::from);
    }

    /** Why nobody can enter with this ticket now, or null if it can be used. */
    private String refusal(Ticket ticket, OrderInfo order) {
        Instant now = clock.instant();
        TicketStatus status = ticket.effectiveStatus(now);
        if (status == TicketStatus.REVOKED) {
            return "Vé đã bị huỷ";
        }
        if (status == TicketStatus.EXPIRED) {
            return "Vé đã hết hạn";
        }
        if (status == TicketStatus.USED || ticket.remainingEntries() <= 0) {
            return "Vé đã dùng hết lượt vào";
        }
        if (!ADMITTING_ORDER_STATUSES.contains(order.status())) {
            return "Đơn hàng " + order.orderCode() + " không còn hiệu lực";
        }
        if (order.balanceDue() != null && order.balanceDue().signum() > 0) {
            // A group pays its balance in cash at the counter before entering (CONFIRMED -> PAID)
            return "Đoàn còn phải thanh toán " + String.format(java.util.Locale.GERMANY, "%,.0f", order.balanceDue()) + " đ. "
                    + "Thu tiền mặt ở mục \"Thu tiền còn lại\" trước khi cho vào cổng";
        }
        LocalDate today = LocalDate.ofInstant(now, VIETNAM);
        if (today.isBefore(ticket.getValidFrom())) {
            return "Vé chỉ dùng được từ ngày " + ticket.getValidFrom().format(DATE);
        }
        return null;
    }

    private GateTicketView view(Ticket ticket, OrderInfo order) {
        String refusal = refusal(ticket, order);
        return new GateTicketView(ticket.getId(), order.orderCode(), ticket.getHolderName(), ticket.getTotalEntries(),
                ticket.getUsedEntries(), ticket.remainingEntries(), maxPeoplePerScan(),
                ticket.effectiveStatus(clock.instant()), ticket.getValidFrom(), ticket.getExpiresAt(),
                refusal == null, refusal);
    }

    private OrderInfo order(Ticket ticket) {
        return orders.find(ticket.getOrderId())
                .orElseThrow(() -> new ResourceNotFoundException("đơn hàng", ticket.getOrderId()));
    }

    private int maxPeoplePerScan() {
        return settings.getInt("ticket.max_people_per_scan");
    }

    /**
     * Accepts the full QR content ({@code ZOOPASS:<token>}) or the bare token typed by hand. Callers fall back
     * to the order code (e.g. ZP261216WS3UPV) when no ticket has that token.
     */
    static String tokenOf(String code) {
        String trimmed = code.trim();
        return trimmed.startsWith(QrCodeService.PREFIX) ? trimmed.substring(QrCodeService.PREFIX.length()) : trimmed;
    }

    private static boolean isStaff(CurrentUser user) {
        return user.hasAnyRole(Role.STAFF, Role.MANAGER, Role.ADMIN);
    }

    private static ApiException unknownCode() {
        return new ApiException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy vé ZooPass với mã QR hoặc mã đơn này");
    }
}
