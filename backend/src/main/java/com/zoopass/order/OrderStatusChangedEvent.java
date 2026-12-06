package com.zoopass.order;

/**
 * Published (Observer pattern) every time an order changes status, inside the same transaction and
 * after the new status has been flushed to the database, so listeners that read {@code orders} with
 * SQL already see it.
 *
 * <p>The e-ticket module listens for it: an order that becomes PAID (individual) or CONFIRMED (group)
 * gets its QR ticket through {@code TicketService.issueTickets(orderId)}.
 */
public record OrderStatusChangedEvent(Long orderId, OrderType orderType, OrderStatus from, OrderStatus to) {
}
