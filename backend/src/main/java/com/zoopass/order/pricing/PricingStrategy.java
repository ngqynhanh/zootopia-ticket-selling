package com.zoopass.order.pricing;

import com.zoopass.order.OrderItem;
import java.util.List;

/**
 * Strategy pattern: turns requested lines into priced order items. Individual orders pay list price
 * ({@link ListPricing}); group bookings get the discounts of their category's policy
 * ({@link GroupPolicyPricing}). New pricing rules (e.g. promotions) are added as new strategies
 * without touching the order service.
 */
public interface PricingStrategy {

    List<OrderItem> price(List<PricingLine> lines);
}
