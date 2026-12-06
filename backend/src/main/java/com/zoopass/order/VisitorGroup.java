package com.zoopass.order;

/**
 * Who a line of tickets is for (values of {@code ck_order_items_visitor_group}). Individual orders use
 * GENERAL; group bookings use it to apply the policy's discounts.
 */
public enum VisitorGroup {
    GENERAL,
    ADULT,
    CHILD,
    INFANT,
    STUDENT,
    TEACHER,
    BENEFICIARY,
    SUPPORT_STAFF
}
