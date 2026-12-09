package com.zoopass.order.pricing;

import com.zoopass.catalog.Combo;
import com.zoopass.catalog.TicketCategory;
import com.zoopass.catalog.TicketType;
import com.zoopass.order.VisitorGroup;

/**
 * A requested line after its product was loaded from the catalog: exactly one of {@code ticketType}
 * and {@code combo} is set.
 */
public record PricingLine(TicketType ticketType, Combo combo, VisitorGroup visitorGroup, int quantity) {

    public static PricingLine ticket(TicketType type, VisitorGroup visitorGroup, int quantity) {
        return new PricingLine(type, null, visitorGroup, quantity);
    }

    public static PricingLine combo(Combo combo, int quantity) {
        return new PricingLine(null, combo, VisitorGroup.GENERAL, quantity);
    }

    public boolean isCategory(TicketCategory category) {
        return ticketType != null && ticketType.getCategory() == category;
    }

    public String productName() {
        return ticketType != null ? ticketType.getName() : combo.getName();
    }
}
