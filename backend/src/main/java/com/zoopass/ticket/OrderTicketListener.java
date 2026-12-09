package com.zoopass.ticket;

import com.zoopass.order.OrderStatus;
import com.zoopass.order.OrderStatusChangedEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Issues the QR e-ticket when an order becomes PAID (individual, or a group's balance) or CONFIRMED (group
 * deposit paid). It runs inside the transaction that moves the order, so a ticket exists exactly when the payment
 * that triggered it is committed. {@link TicketService#issueTickets} is idempotent: a group that reaches PAID after
 * CONFIRMED keeps its ticket.
 */
@Component
class OrderTicketListener {

    private static final Logger log = LoggerFactory.getLogger(OrderTicketListener.class);

    private final TicketService ticketService;
    private final OrderLookup orders;

    OrderTicketListener(TicketService ticketService, OrderLookup orders) {
        this.ticketService = ticketService;
        this.orders = orders;
    }

    @EventListener
    void onStatusChanged(OrderStatusChangedEvent event) {
        if (event.to() != OrderStatus.PAID && event.to() != OrderStatus.CONFIRMED) {
            return;
        }
        // An exception here would roll the payment back, so an order nobody can enter with (only services such
        // as guides or the train) is skipped instead of failing the payment.
        if (orders.entryCount(event.orderId()) <= 0) {
            log.warn("Order {} is {} but admits nobody at the gate: no e-ticket issued", event.orderId(), event.to());
            return;
        }
        ticketService.issueTickets(event.orderId());
    }
}
