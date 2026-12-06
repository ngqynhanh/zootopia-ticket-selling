package com.zoopass.order;

import com.zoopass.payment.PaymentPurpose;
import com.zoopass.payment.PaymentSucceededEvent;
import java.math.BigDecimal;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Applies a payment confirmed by a gateway (VNPay) to its order, in the same transaction that records the
 * payment: the amount is added to {@code paid_amount} and the order moves on through the state machine
 * (deposit: APPROVED / AWAITING_DEPOSIT → CONFIRMED; full or remaining amount → PAID). The PAID / CONFIRMED
 * transition then issues the e-ticket like any other status change.
 *
 * <p>Money taken by the gateway is never rejected here: if the order can no longer accept it (it expired or
 * was cancelled while the customer was on the payment page), the payment stays recorded as SUCCESS for staff
 * to refund, and a warning is logged.
 */
@Component
public class OrderPaymentListener {

    private static final Logger log = LoggerFactory.getLogger(OrderPaymentListener.class);

    private final OrderRepository orders;
    private final OrderWorkflow workflow;

    public OrderPaymentListener(OrderRepository orders, OrderWorkflow workflow) {
        this.orders = orders;
        this.workflow = workflow;
    }

    @EventListener
    @Transactional
    public void onPaymentSucceeded(PaymentSucceededEvent event) {
        Order order = orders.findByIdForUpdate(event.orderId()).orElse(null);
        if (order == null) {
            log.warn("Payment {} succeeded for missing order {}", event.paymentId(), event.orderId());
            return;
        }
        OrderStatus target = targetOf(order.getStatus(), event.purpose());
        BigDecimal newPaid = order.getPaidAmount().add(event.amount());
        if (target == null || newPaid.compareTo(order.getTotalAmount()) > 0) {
            log.warn("Payment {} ({} {}) cannot be applied to order {} in status {} (paid {} of {}); refund needed",
                    event.paymentId(), event.purpose(), event.amount(), order.getOrderCode(), order.getStatus(),
                    order.getPaidAmount(), order.getTotalAmount());
            return;
        }
        order.recordPayment(newPaid);
        if (target == OrderStatus.PAID && newPaid.compareTo(order.getTotalAmount()) < 0) {
            // Partial payment of the balance: keep waiting for the rest.
            orders.saveAndFlush(order);
            return;
        }
        workflow.move(order, target);
    }

    private static OrderStatus targetOf(OrderStatus status, PaymentPurpose purpose) {
        return switch (purpose) {
            case DEPOSIT -> status == OrderStatus.APPROVED || status == OrderStatus.AWAITING_DEPOSIT
                    ? OrderStatus.CONFIRMED : null;
            case FULL -> status == OrderStatus.PENDING_PAYMENT ? OrderStatus.PAID : null;
            case REMAINING -> status == OrderStatus.CONFIRMED ? OrderStatus.PAID : null;
        };
    }
}
