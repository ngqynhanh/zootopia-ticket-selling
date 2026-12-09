package com.zoopass.order;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;

/**
 * The order state machine's single entry point: every status change goes through {@link #move}, which
 * checks the transition, records it in the audit log (the order's history) and publishes
 * {@link OrderStatusChangedEvent}. Call it inside a transaction that holds the order row lock.
 */
@Component
public class OrderWorkflow {

    static final String ENTITY = "ORDER";

    private final OrderRepository orders;
    private final AuditLogService auditLog;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    public OrderWorkflow(OrderRepository orders, AuditLogService auditLog, ApplicationEventPublisher events,
                         Clock clock) {
        this.orders = orders;
        this.auditLog = auditLog;
        this.events = events;
        this.clock = clock;
    }

    /**
     * @return the previous status
     * @throws com.zoopass.common.exception.BusinessRuleException if the transition is not allowed
     */
    public OrderStatus move(Order order, OrderStatus target) {
        OrderStatus previous = order.moveTo(target, clock.instant());
        // Flush so listeners that query the orders table (e-tickets) see the new status.
        orders.saveAndFlush(order);

        Map<String, Object> after = new LinkedHashMap<>();
        after.put("status", target);
        after.put("paidAmount", order.getPaidAmount());
        if (order.getCancelReason() != null) {
            after.put("cancelReason", order.getCancelReason());
        }
        auditLog.record(AuditAction.UPDATED, ENTITY, order.getId(), Map.of("status", previous), after);
        events.publishEvent(new OrderStatusChangedEvent(order.getId(), order.getOrderType(), previous, target));
        return previous;
    }
}
