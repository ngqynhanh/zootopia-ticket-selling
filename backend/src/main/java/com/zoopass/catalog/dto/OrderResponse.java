package com.zoopass.catalog.dto;

import com.zoopass.catalog.GroupCategory;
import com.zoopass.catalog.OrderStatus;
import com.zoopass.common.entity.Order;

import java.time.Instant;
import java.util.List;
import java.math.BigDecimal;
import java.time.LocalDate;

public record OrderResponse(
        Long id,
        String code,
        Long userId,
        LocalDate visitDate,
        OrderStatus status,
        List<Item> items,
        BigDecimal subtotal,      // sum of lines, before discount
        BigDecimal discount,      // 0 for individual orders
        BigDecimal total,         // subtotal - discount
        Group group,              // null for individual orders
        Instant createdAt) {

    public record Item(String ticketCode, String ticketName, BigDecimal unitPrice,
                       int quantity, int entries, BigDecimal lineTotal) {}

    public record Group(GroupCategory category, String organization, int visitors, int guides,
                        BigDecimal deposit, BigDecimal balance) {}

    public static OrderResponse from(Order o) {
        List<Item> items = o.getItems().stream()
                .map(i -> new Item(i.getTicketCode(), i.getTicketName(), i.getUnitPrice(),
                        i.getQuantity(), i.getEntries(), i.getLineTotal()))
                .toList();

        Group group = o.isGroup()
                ? new Group(o.getGroupCategory(), o.getOrganization(), o.getVisitors(), o.getGuides(),
                o.getDeposit(), o.getTotal().subtract(o.getDeposit()))
                : null;

        return new OrderResponse(o.getId(), o.getCode(), o.getUserId(), o.getVisitDate(), o.getStatus(),
                items, o.getTotal().add(o.getDiscount()), o.getDiscount(), o.getTotal(),
                group, o.getCreatedAt());
    }
}