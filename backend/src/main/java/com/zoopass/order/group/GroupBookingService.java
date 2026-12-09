package com.zoopass.order.group;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.catalog.TicketCategory;
import com.zoopass.catalog.TicketType;
import com.zoopass.catalog.TicketTypeRepository;
import com.zoopass.common.exception.BusinessRuleException;
import com.zoopass.common.exception.FieldValidationException;
import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.order.Order;
import com.zoopass.order.OrderItem;
import com.zoopass.order.OrderRepository;
import com.zoopass.order.OrderRules;
import com.zoopass.order.OrderStatus;
import com.zoopass.order.OrderSupport;
import com.zoopass.order.OrderType;
import com.zoopass.order.OrderWorkflow;
import com.zoopass.order.VisitorGroup;
import com.zoopass.order.dto.OrderRequests;
import com.zoopass.order.dto.OrderResponse;
import com.zoopass.order.pricing.GroupPolicyPricing;
import com.zoopass.order.pricing.PricingLine;
import com.zoopass.security.CurrentUser;
import com.zoopass.setting.SystemSettingService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

/**
 * Group bookings (at least {@code min_group_size} visitors): pricing from the category's policy, guides
 * (one per 50 visitors), the 30% deposit, and the document-verification outcome.
 */
@Service
public class GroupBookingService {

    private static final Set<TicketCategory> GROUP_CATEGORIES =
            Set.of(TicketCategory.GATE, TicketCategory.TRAIN, TicketCategory.TOUR);
    private static final String DEFAULT_REJECT_REASON = "Giấy tờ chưa hợp lệ";

    private final OrderRepository orders;
    private final GroupBookingRepository bookings;
    private final GroupPolicyRepository policies;
    private final TicketTypeRepository ticketTypes;
    private final OrderSupport support;
    private final OrderWorkflow workflow;
    private final SystemSettingService settings;
    private final AuditLogService auditLog;
    private final Clock clock;

    public GroupBookingService(OrderRepository orders, GroupBookingRepository bookings, GroupPolicyRepository policies,
                               TicketTypeRepository ticketTypes, OrderSupport support, OrderWorkflow workflow,
                               SystemSettingService settings, AuditLogService auditLog, Clock clock) {
        this.orders = orders;
        this.bookings = bookings;
        this.policies = policies;
        this.ticketTypes = ticketTypes;
        this.support = support;
        this.workflow = workflow;
        this.settings = settings;
        this.auditLog = auditLog;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<GroupPolicy> activePolicies() {
        return policies.findByActiveTrueOrderByIdAsc();
    }

    /**
     * Creates a GROUP order and its group booking. Categories that need proof documents start in
     * PENDING_VERIFICATION (documents are uploaded and reviewed through the verification module);
     * the others go straight to AWAITING_DEPOSIT.
     */
    @Transactional
    public OrderResponse create(OrderRequests.CreateGroupBooking request, CurrentUser user) {
        support.checkVisitDate(request.visitDate());
        GroupPolicy policy = policies.findByGroupCategoryAndActiveTrue(request.category())
                .orElseThrow(() -> new BusinessRuleException("Loại đoàn này hiện không nhận đặt vé"));

        List<PricingLine> lines = resolve(request.items());
        OrderRules.checkLines(lines);
        int visitors = lines.stream()
                .filter(line -> line.isCategory(TicketCategory.GATE))
                .mapToInt(PricingLine::quantity)
                .sum();
        if (visitors < policy.getMinGroupSize()) {
            throw new FieldValidationException("items",
                    "Đoàn cần tối thiểu " + policy.getMinGroupSize() + " khách (tính theo vé cổng)");
        }

        List<OrderItem> items = new ArrayList<>(new GroupPolicyPricing(policy).price(lines));
        int guides = 0;
        if (request.guideLanguage() != null) {
            int perGuide = settings.getInt("group.max_visitors_per_guide");
            guides = (visitors + perGuide - 1) / perGuide;
            TicketType guide = ticketTypes.findByCodeIgnoreCase("GUIDE_" + request.guideLanguage())
                    .filter(TicketType::isActive)
                    .orElseThrow(() -> new BusinessRuleException("Dịch vụ thuyết minh viên hiện không khả dụng"));
            items.add(OrderItem.ticket(guide, VisitorGroup.GENERAL, guides, BigDecimal.ZERO));
        }

        OrderStatus initial = policy.isRequiresVerification()
                ? OrderStatus.PENDING_VERIFICATION : OrderStatus.AWAITING_DEPOSIT;
        Order order = new Order(support.newOrderCode(), user.id(), OrderType.GROUP, initial, request.visitDate(),
                support.contactEmail(user, request.contactEmail()), request.contactPhone().trim(),
                blankToNull(request.note()), clock.instant());
        items.forEach(order::addItem);
        orders.save(order);

        BigDecimal deposit = order.getTotalAmount().multiply(policy.getDepositPercent())
                .divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP);
        boolean usesTrain = lines.stream().anyMatch(line -> line.isCategory(TicketCategory.TRAIN));
        GroupBooking booking = bookings.save(new GroupBooking(order, policy, request.organizationName().trim(),
                blankToNull(request.organizationAddress()), request.contactName().trim(), request.contactPhone().trim(),
                visitors, guides, guides > 0 ? request.guideLanguage() : null, usesTrain, deposit));

        OrderResponse created = OrderResponse.from(order, booking);
        auditLog.record(AuditAction.CREATED, "ORDER", order.getId(), null, created);
        return created;
    }

    /**
     * Applies staff's decision on the group's documents: the booking becomes APPROVED/REJECTED and the
     * order moves PENDING_VERIFICATION → APPROVED/REJECTED. Called by the verification module's event
     * listener once it has decided (e.g. all documents approved). Does nothing if the order is no longer
     * waiting for verification, so repeated calls are harmless.
     */
    @Transactional
    public void applyVerificationResult(Long groupBookingId, boolean approved, String reason, Long reviewerId) {
        GroupBooking booking = bookings.findByIdForUpdate(groupBookingId)
                .orElseThrow(() -> new ResourceNotFoundException("hồ sơ đoàn", groupBookingId));
        Order order = booking.getOrder();
        if (order.getStatus() != OrderStatus.PENDING_VERIFICATION) {
            return;
        }
        String rejectReason = StringUtils.hasText(reason) ? reason.trim() : DEFAULT_REJECT_REASON;
        booking.recordReview(approved, reviewerId, rejectReason, clock.instant());
        workflow.move(order, approved ? OrderStatus.APPROVED : OrderStatus.REJECTED);
    }

    /** After a rejection the customer uploads new documents and sends the booking back for review. */
    @Transactional
    public OrderResponse resubmit(Long orderId, CurrentUser user) {
        Order order = support.lockForUser(orderId, user, false);
        if (order.getOrderType() != OrderType.GROUP || order.getStatus() != OrderStatus.REJECTED) {
            throw new BusinessRuleException("Chỉ gửi duyệt lại được đơn đoàn đã bị từ chối");
        }
        GroupBooking booking = support.bookingOf(order);
        // Without a new document there is nothing for staff to review, and the booking could never be approved.
        if (bookings.countPendingDocuments(booking.getId()) == 0) {
            throw new BusinessRuleException("Vui lòng tải lên minh chứng mới trước khi gửi duyệt lại");
        }
        booking.resubmit();
        workflow.move(order, OrderStatus.PENDING_VERIFICATION);
        return OrderResponse.from(order, booking);
    }

    /** Loads each ticket type; the same (type, visitor group) requested twice becomes one line. */
    private List<PricingLine> resolve(List<OrderRequests.GroupLine> requested) {
        Map<String, OrderRequests.GroupLine> merged = new LinkedHashMap<>();
        for (OrderRequests.GroupLine line : requested) {
            merged.merge(line.ticketTypeId() + ":" + line.visitorGroup(), line,
                    (a, b) -> new OrderRequests.GroupLine(a.ticketTypeId(), a.visitorGroup(), a.quantity() + b.quantity()));
        }
        List<PricingLine> lines = new ArrayList<>();
        for (OrderRequests.GroupLine line : merged.values()) {
            TicketType type = support.activeTicketType(line.ticketTypeId());
            if (!GROUP_CATEGORIES.contains(type.getCategory())) {
                throw new FieldValidationException("items", type.getName() + " không áp dụng cho vé đoàn");
            }
            lines.add(PricingLine.ticket(type, line.visitorGroup(), line.quantity()));
        }
        return lines;
    }

    private static String blankToNull(String value) {
        return StringUtils.hasText(value) ? value.trim() : null;
    }
}
