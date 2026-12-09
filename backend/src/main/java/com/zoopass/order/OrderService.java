package com.zoopass.order;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.exception.BusinessRuleException;
import com.zoopass.common.exception.FieldValidationException;
import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.order.dto.OrderRequests;
import com.zoopass.order.dto.OrderResponse;
import com.zoopass.order.group.GroupBooking;
import com.zoopass.order.group.GroupBookingRepository;
import com.zoopass.order.pricing.ListPricing;
import com.zoopass.order.pricing.PricingLine;
import com.zoopass.payment.CashPaymentService;
import com.zoopass.security.CurrentUser;
import com.zoopass.setting.SystemSettingService;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

/** Individual orders, payment (mock), cancellation, listing and payment-timeout expiry. */
@Service
public class OrderService {

    private static final Logger log = LoggerFactory.getLogger(OrderService.class);

    private final OrderRepository orders;
    private final GroupBookingRepository groupBookings;
    private final OrderSupport support;
    private final OrderWorkflow workflow;
    private final SystemSettingService settings;
    private final AuditLogService auditLog;
    private final CashPaymentService cashPayments;
    private final Clock clock;

    public OrderService(OrderRepository orders, GroupBookingRepository groupBookings, OrderSupport support,
                        OrderWorkflow workflow, SystemSettingService settings, AuditLogService auditLog,
                        CashPaymentService cashPayments, Clock clock) {
        this.orders = orders;
        this.groupBookings = groupBookings;
        this.support = support;
        this.workflow = workflow;
        this.settings = settings;
        this.auditLog = auditLog;
        this.cashPayments = cashPayments;
        this.clock = clock;
    }

    /** Creates an individual order priced from the catalog; it must be paid before the payment deadline. */
    @Transactional
    public OrderResponse createIndividual(OrderRequests.CreateOrder request, CurrentUser user) {
        support.checkVisitDate(request.visitDate());
        List<PricingLine> lines = resolve(request.items());
        OrderRules.checkLines(lines);

        Instant now = clock.instant();
        Order order = new Order(support.newOrderCode(), user.id(), OrderType.INDIVIDUAL, OrderStatus.PENDING_PAYMENT,
                request.visitDate(), support.contactEmail(user, request.contactEmail()),
                blankToNull(request.contactPhone()), blankToNull(request.note()), now);
        new ListPricing().price(lines).forEach(order::addItem);
        order.setPaymentDeadline(now.plus(Duration.ofMinutes(settings.getInt("order.payment_timeout_minutes"))));
        orders.save(order);

        OrderResponse created = OrderResponse.from(order, null);
        auditLog.record(AuditAction.CREATED, OrderWorkflow.ENTITY, order.getId(), null, created);
        return created;
    }

    /**
     * Customer: mock payment (stands in for the payment gateway callback) of an individual order (→ PAID) or
     * of a group deposit (APPROVED/AWAITING_DEPOSIT → CONFIRMED).
     * Staff: records the balance of a CONFIRMED group order paid in cash at the counter (→ PAID). The balance
     * is never paid online.
     */
    @Transactional
    public OrderResponse pay(Long orderId, CurrentUser user) {
        Order order = support.lockForUser(orderId, user, true);
        GroupBooking booking = support.bookingOf(order);
        if (order.getStatus() == OrderStatus.CONFIRMED) {
            if (!OrderSupport.isStaff(user)) {
                throw new BusinessRuleException("Phần còn lại của đơn đoàn được thanh toán tại quầy vào ngày tham quan");
            }
            BigDecimal due = order.getTotalAmount().subtract(order.getPaidAmount());
            if (due.signum() <= 0) {
                throw new BusinessRuleException("Đơn hàng không còn khoản nào cần thanh toán");
            }
            cashPayments.recordRemaining(order.getId(), order.getOrderCode(), due, user.id());
            return OrderResponse.from(order, booking);
        }
        if (!order.getUserId().equals(user.id())) {
            // Staff reached here (others were refused by lockForUser): nothing to collect at the counter
            throw new BusinessRuleException(
                    "Nhân viên chỉ thu phần còn lại của đơn đoàn đã đặt cọc; đơn đang ở trạng thái " + order.getStatus());
        }
        if (order.isPaymentOverdue(clock.instant())) {
            throw new BusinessRuleException("Đơn đã quá hạn thanh toán, vui lòng đặt lại");
        }
        switch (order.getStatus()) {
            case PENDING_PAYMENT -> {
                order.recordPayment(order.getTotalAmount());
                workflow.move(order, OrderStatus.PAID);
            }
            case APPROVED, AWAITING_DEPOSIT -> {
                order.recordPayment(order.getPaidAmount().add(booking.getDepositAmount()));
                workflow.move(order, OrderStatus.CONFIRMED);
            }
            case PENDING_VERIFICATION, REJECTED ->
                    throw new BusinessRuleException("Đơn đoàn cần được duyệt giấy tờ trước khi đặt cọc");
            default -> throw new BusinessRuleException("Đơn ở trạng thái " + order.getStatus() + " không cần thanh toán");
        }
        return OrderResponse.from(order, booking);
    }

    /** Cancels an order that is not paid in full yet (owner, or staff for any order). */
    @Transactional
    public OrderResponse cancel(Long orderId, CurrentUser user, String reason) {
        Order order = support.lockForUser(orderId, user, true);
        String why = StringUtils.hasText(reason) ? reason.trim()
                : OrderSupport.isStaff(user) && !order.getUserId().equals(user.id())
                ? "Nhân viên hủy đơn" : "Khách hàng hủy đơn";
        if (!order.getStatus().canMoveTo(OrderStatus.CANCELLED)) {
            throw new BusinessRuleException("Đơn ở trạng thái " + order.getStatus() + " không thể hủy");
        }
        order.setCancelReason(why);
        workflow.move(order, OrderStatus.CANCELLED);
        return support.toResponse(order);
    }

    @Transactional(readOnly = true)
    public OrderResponse get(Long orderId, CurrentUser user) {
        Order order = orders.findById(orderId).orElseThrow(() -> new ResourceNotFoundException("đơn hàng", orderId));
        support.checkAccess(order, user, true);
        return support.toResponse(order);
    }

    @Transactional(readOnly = true)
    public PageResponse<OrderResponse> mine(CurrentUser user, OrderStatus status, Pageable pageable) {
        Page<Order> page = status == null
                ? orders.findByUserId(user.id(), pageable)
                : orders.findByUserIdAndStatus(user.id(), status, pageable);
        return toPage(page);
    }

    /** Staff list of all orders with filters. */
    @Transactional(readOnly = true)
    public PageResponse<OrderResponse> search(OrderRequests.Search search, Pageable pageable) {
        return toPage(orders.findAll(OrderSpecifications.matching(search), pageable));
    }

    /**
     * Individual orders not paid before their deadline become EXPIRED (run every minute by
     * {@link OrderExpiryJob}).
     *
     * @return how many orders expired
     */
    @Transactional
    public int expireOverdue() {
        Instant now = clock.instant();
        int expired = 0;
        for (Order candidate : orders.findByStatusAndPaymentDeadlineBefore(OrderStatus.PENDING_PAYMENT, now)) {
            // Re-read under lock: the customer may be paying at this very moment.
            Order order = orders.findByIdForUpdate(candidate.getId()).orElseThrow();
            if (order.isPaymentOverdue(now)) {
                workflow.move(order, OrderStatus.EXPIRED);
                expired++;
            }
        }
        if (expired > 0) {
            log.info("Expired {} unpaid order(s)", expired);
        }
        return expired;
    }

    /**
     * Group orders whose visit date has passed without the deposit being paid (APPROVED / AWAITING_DEPOSIT)
     * become EXPIRED. Run nightly by {@code ScheduledJobs}.
     *
     * @return how many orders expired
     */
    @Transactional
    public int expireUnconfirmedGroups() {
        LocalDate today = LocalDate.now(clock.withZone(OrderRules.ZOO_ZONE));
        int expired = 0;
        for (Order candidate : orders.findByStatusInAndVisitDateBefore(
                List.of(OrderStatus.APPROVED, OrderStatus.AWAITING_DEPOSIT), today)) {
            Order order = orders.findByIdForUpdate(candidate.getId()).orElseThrow();
            if (order.getStatus().canMoveTo(OrderStatus.EXPIRED)) {
                workflow.move(order, OrderStatus.EXPIRED);
                expired++;
            }
        }
        if (expired > 0) {
            log.info("Expired {} unconfirmed group order(s) past their visit date", expired);
        }
        return expired;
    }

    /** Loads each requested product; the same product requested twice becomes one line. */
    private List<PricingLine> resolve(List<OrderRequests.Line> requested) {
        Map<String, Integer> quantities = new LinkedHashMap<>();
        for (OrderRequests.Line line : requested) {
            if ((line.ticketTypeId() == null) == (line.comboId() == null)) {
                throw new FieldValidationException("items", "Mỗi dòng phải chọn đúng 1 loại vé hoặc 1 combo");
            }
            String key = line.ticketTypeId() != null ? "T" + line.ticketTypeId() : "C" + line.comboId();
            quantities.merge(key, line.quantity(), Integer::sum);
        }
        List<PricingLine> lines = new ArrayList<>();
        quantities.forEach((key, quantity) -> {
            Long id = Long.valueOf(key.substring(1));
            lines.add(key.charAt(0) == 'T'
                    ? PricingLine.ticket(support.activeTicketType(id), VisitorGroup.GENERAL, quantity)
                    : PricingLine.combo(support.activeCombo(id), quantity));
        });
        return lines;
    }

    private PageResponse<OrderResponse> toPage(Page<Order> page) {
        List<Long> groupIds = page.getContent().stream()
                .filter(order -> order.getOrderType() == OrderType.GROUP)
                .map(Order::getId)
                .toList();
        Map<Long, GroupBooking> bookings = groupIds.isEmpty() ? Map.of()
                : groupBookings.findByOrderIdIn(groupIds).stream()
                        .collect(Collectors.toMap(booking -> booking.getOrder().getId(), Function.identity()));
        return PageResponse.of(page, order -> OrderResponse.from(order, bookings.get(order.getId())));
    }

    static String blankToNull(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }
}
