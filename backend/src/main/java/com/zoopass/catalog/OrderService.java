package com.zoopass.catalog;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.catalog.dto.OrderRequest;
import com.zoopass.catalog.dto.OrderResponse;
import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.entity.Order;
import com.zoopass.common.entity.OrderItem;
import com.zoopass.common.exception.ConflictException;
import com.zoopass.common.exception.FieldValidationException;
import com.zoopass.common.exception.ResourceNotFoundException;
import org.springframework.context.annotation.Bean;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;



@Service
public class OrderService {
    private static final String ENTITY = "ORDER";
    private static final int MAX_DAYS_AHEAD = 30;
    // adjust to match your seed data
    private static final String ADULT_CODE = "GATE_ADULT";
    private static final String INFANT_CODE = "GATE_INFANT";
    private static final int MIN_GROUP_SIZE = 20;       // placeholder, check your spec
    private static final int VISITORS_PER_GUIDE = 50;
    private static final String GUIDE_CODE = "SERVICE_GUIDE";
    private final OrderRepository orders;
    private final TicketTypeRepository ticketTypes;
    private final AuditLogService auditLog;
    private final Clock clock;
    private final OrderDocumentRepository documents;

    @Bean

    Clock clock() { return Clock.system(ZoneId.of("Asia/Ho_Chi_Minh")); }
    public OrderService(OrderRepository orders, TicketTypeRepository ticketTypes,
                        AuditLogService auditLog, Clock clock, OrderDocumentRepository documents) {
        this.orders = orders;
        this.ticketTypes = ticketTypes;
        this.auditLog = auditLog;
        this.clock = clock;
        this.documents = documents;
    }

    @Transactional
    public OrderResponse create(OrderRequest request, Long userId) {
        // booking date
        LocalDate today = LocalDate.now(clock);
        if (request.visitDate().isBefore(today) || request.visitDate().isAfter(today.plusDays(MAX_DAYS_AHEAD))) {
            throw new FieldValidationException("visitDate",
                    "Ngày tham quan phải trong vòng " + MAX_DAYS_AHEAD + " ngày kể từ hôm nay");
        }
        // merge duplicate lines, then load types from DB
        Map<Long, Integer> qtyById = request.items().stream()
                .collect(Collectors.toMap(OrderRequest.Line::ticketTypeId, OrderRequest.Line::quantity, Integer::sum));
        Map<Long, TicketType> types = ticketTypes.findAllById(qtyById.keySet()).stream()
                .filter(TicketType::isActive)
                .collect(Collectors.toMap(TicketType::getId, t -> t));

        if (types.size() != qtyById.size()) {
            throw new FieldValidationException("items", "Có loại vé không tồn tại hoặc đã ngừng bán");
        }

        Order order = new Order(newCode(), userId, request.visitDate());

        int adults = 0, infants = 0, visitors = 0;
        for (var entry : qtyById.entrySet()) {
            TicketType type = types.get(entry.getKey());
            int qty = entry.getValue();
            if (qty < type.getMinQuantity()) {
                throw new FieldValidationException("items",
                        type.getName() + " yêu cầu tối thiểu " + type.getMinQuantity() + " vé");
            }
            if (ADULT_CODE.equals(type.getCode())) adults += qty;
            if (INFANT_CODE.equals(type.getCode())) infants += qty;
            if (type.getCategory() == TicketCategory.GATE) visitors += qty;
            order.addItem(new OrderItem(order, type, qty));
        }

        if (infants > 0 && adults == 0) {
            throw new FieldValidationException("items", "Vé em bé phải đi kèm ít nhất 1 vé người lớn");
        }

        if (request.group() != null) {
            if (visitors < MIN_GROUP_SIZE) {
                throw new FieldValidationException("items", "Đoàn phải có tối thiểu " + MIN_GROUP_SIZE + " khách");
            }
            // discount applies to tickets only, so compute it before adding the guide line
            BigDecimal discount = request.group().category().discount(order.getTotal(), visitors);
            int guides = (visitors + VISITORS_PER_GUIDE - 1) / VISITORS_PER_GUIDE;   // ceil(visitors / 50)
            TicketType guide = ticketTypes.findByCodeIgnoreCase(GUIDE_CODE).filter(TicketType::isActive)
                    .orElseThrow(() -> new ConflictException("Chưa cấu hình dịch vụ hướng dẫn viên"));
            order.addItem(new OrderItem(order, guide, guides));
            order.applyGroup(request.group().category(), request.group().organization().trim(),
                    visitors, guides, discount);
        }

        orders.saveAndFlush(order);
        OrderResponse created = OrderResponse.from(order);
        auditLog.record(AuditAction.CREATED, ENTITY, order.getId(), null, created);
        return created;
    }

    @Transactional
    public OrderResponse transition(Long id, OrderStatus target) {
        Order order = orders.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("đơn hàng", id));
        OrderResponse before = OrderResponse.from(order);
        order.transitionTo(target);
        OrderResponse after = OrderResponse.from(order);
        auditLog.record(AuditAction.STATUS_CHANGED, ENTITY, id, before, after);
        return after;
    }
    private static String newCode() {
        return "ORD-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
    }

    @Transactional(readOnly = true)
    public PageResponse<OrderResponse> reviewQueue(Pageable pageable) {
        return PageResponse.of(orders.findByStatus(OrderStatus.PENDING_REVIEW, pageable), OrderResponse::from);
    }

    @Transactional
    public OrderResponse review(Long id, boolean approve) {
        Order order = find(id);
        if (approve && !documents.existsByOrderId(id)) {
            throw new ConflictException("Đơn chưa có tài liệu chứng minh");
        }
        return move(order, approve ? OrderStatus.APPROVED : OrderStatus.CANCELLED);
    }

    /** Stand-in for the payment gateway callback. */
    @Transactional
    public OrderResponse pay(Long id, Long userId) {
        Order order = findOwned(id, userId);
        OrderStatus target = switch (order.getStatus()) {
            case PENDING_PAYMENT, DEPOSIT_PAID -> OrderStatus.PAID;
            case APPROVED -> OrderStatus.DEPOSIT_PAID;     // group: pay the 30% deposit first
            default -> throw new ConflictException("Đơn ở trạng thái " + order.getStatus() + " không thể thanh toán");
        };
        return move(order, target);
    }

    @Transactional
    public OrderResponse cancel(Long id, Long userId) {
        return move(findOwned(id, userId), OrderStatus.CANCELLED);   // state machine rejects illegal cases
    }

    private OrderResponse move(Order order, OrderStatus target) {
        OrderResponse before = OrderResponse.from(order);
        order.transitionTo(target);
        OrderResponse after = OrderResponse.from(order);
        auditLog.record(AuditAction.STATUS_CHANGED, ENTITY, order.getId(), before, after);
        return after;
    }

    private Order find(Long id) {
        return orders.findById(id).orElseThrow(() -> new ResourceNotFoundException("đơn hàng", id));
    }

    private Order findOwned(Long id, Long userId) {
        Order order = find(id);
        if (!order.getUserId().equals(userId)) throw new ResourceNotFoundException("đơn hàng", id); // hide existence
        return order;
    }
}
