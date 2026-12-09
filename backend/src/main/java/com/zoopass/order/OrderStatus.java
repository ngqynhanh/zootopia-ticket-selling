package com.zoopass.order;

import java.util.EnumSet;
import java.util.Set;

/**
 * Order states, exactly the values allowed by {@code ck_orders_status} in V1.
 *
 * <pre>
 * Individual:  PENDING_PAYMENT ─pay─▶ PAID ─▶ COMPLETED
 *                     └─▶ CANCELLED / EXPIRED (not paid within the timeout)
 *
 * Group, documents required (SOCIAL_WELFARE, REVOLUTIONARY_MERIT):
 *   PENDING_VERIFICATION ─approve─▶ APPROVED ─deposit─▶ CONFIRMED ─balance─▶ PAID ─▶ COMPLETED
 *            ▲   └─reject─▶ REJECTED ─resubmit─┘
 * Group, no documents (PRESCHOOL, STANDARD):
 *   AWAITING_DEPOSIT ─deposit─▶ CONFIRMED ─balance─▶ PAID ─▶ COMPLETED
 * </pre>
 *
 * The e-ticket is issued when an order reaches PAID (individual) or CONFIRMED (group).
 * DRAFT, SUBMITTED and TICKET_ISSUED exist in the schema but are not used by this flow.
 */
public enum OrderStatus {
    DRAFT,
    PENDING_PAYMENT,
    SUBMITTED,
    PENDING_VERIFICATION,
    APPROVED,
    REJECTED,
    AWAITING_DEPOSIT,
    CONFIRMED,
    PAID,
    TICKET_ISSUED,
    COMPLETED,
    EXPIRED,
    CANCELLED;

    /** States this one may move to. Anything else is rejected by {@link Order#moveTo}. */
    public Set<OrderStatus> next() {
        return switch (this) {
            case PENDING_PAYMENT -> EnumSet.of(PAID, CANCELLED, EXPIRED);
            case PENDING_VERIFICATION -> EnumSet.of(APPROVED, REJECTED, CANCELLED);
            case REJECTED -> EnumSet.of(PENDING_VERIFICATION, CANCELLED);
            case APPROVED, AWAITING_DEPOSIT -> EnumSet.of(CONFIRMED, CANCELLED, EXPIRED);
            case CONFIRMED -> EnumSet.of(PAID, CANCELLED);
            case PAID -> EnumSet.of(COMPLETED);
            case DRAFT, SUBMITTED, TICKET_ISSUED, COMPLETED, EXPIRED, CANCELLED -> EnumSet.noneOf(OrderStatus.class);
        };
    }

    public boolean canMoveTo(OrderStatus target) {
        return next().contains(target);
    }
}
