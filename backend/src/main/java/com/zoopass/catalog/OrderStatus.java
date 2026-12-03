package com.zoopass.catalog;

import java.util.EnumSet;
import java.util.Set;

public enum OrderStatus {
    PENDING_PAYMENT, PENDING_REVIEW, APPROVED, DEPOSIT_PAID,
    PAID, COMPLETED, CANCELLED, EXPIRED, REFUNDED;
    public Set<OrderStatus> next() {
        return switch (this) {
            case PENDING_PAYMENT -> EnumSet.of(PAID, CANCELLED, EXPIRED);
            case PENDING_REVIEW  -> EnumSet.of(APPROVED, CANCELLED);
            case APPROVED        -> EnumSet.of(DEPOSIT_PAID, CANCELLED, EXPIRED);
            case DEPOSIT_PAID    -> EnumSet.of(PAID, CANCELLED);
            case PAID            -> EnumSet.of(COMPLETED, REFUNDED);
            case COMPLETED, CANCELLED, EXPIRED, REFUNDED -> EnumSet.noneOf(OrderStatus.class);
        };
    }
}
