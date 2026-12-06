package com.zoopass.order.pricing;

import com.zoopass.order.OrderItem;
import java.math.BigDecimal;
import java.util.List;

/** Individual orders: every line at its catalog price, no discount. */
public final class ListPricing implements PricingStrategy {

    @Override
    public List<OrderItem> price(List<PricingLine> lines) {
        return lines.stream()
                .map(line -> line.ticketType() != null
                        ? OrderItem.ticket(line.ticketType(), line.visitorGroup(), line.quantity(), BigDecimal.ZERO)
                        : OrderItem.combo(line.combo(), line.quantity()))
                .toList();
    }
}
