package com.zoopass.order.pricing;

import com.zoopass.catalog.TicketCategory;
import com.zoopass.order.OrderItem;
import com.zoopass.order.VisitorGroup;
import com.zoopass.order.group.GroupPolicy;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * Group bookings: discounts come from the category's row in {@code group_policies}.
 *
 * <ul>
 *   <li>Gate tickets: BENEFICIARY lines get the beneficiary discount, SUPPORT_STAFF lines the staff
 *       discount, STUDENT lines the visitor discount.</li>
 *   <li>Other gate lines (ADULT, TEACHER, ...) also get the visitor discount, except in student
 *       policies (those with "one free adult per N students", i.e. preschool), where the discount is for
 *       the students only and adults instead get one free ticket per N students.</li>
 *   <li>Train tickets get the train discount. Tours and combos are not discounted.</li>
 * </ul>
 */
public final class GroupPolicyPricing implements PricingStrategy {

    private static final BigDecimal FREE = BigDecimal.valueOf(100);

    private final GroupPolicy policy;

    public GroupPolicyPricing(GroupPolicy policy) {
        this.policy = policy;
    }

    @Override
    public List<OrderItem> price(List<PricingLine> lines) {
        boolean studentPolicy = policy.getFreeAdultPerStudents() != null;
        int freeAdultsLeft = studentPolicy ? students(lines) / policy.getFreeAdultPerStudents() : 0;

        List<OrderItem> items = new ArrayList<>();
        for (PricingLine line : lines) {
            if (line.combo() != null) {
                items.add(OrderItem.combo(line.combo(), line.quantity()));
            } else if (line.isCategory(TicketCategory.GATE)) {
                int quantity = line.quantity();
                if (studentPolicy && isAccompanyingAdult(line.visitorGroup()) && freeAdultsLeft > 0) {
                    int free = Math.min(freeAdultsLeft, quantity);
                    items.add(OrderItem.ticket(line.ticketType(), line.visitorGroup(), free, FREE));
                    freeAdultsLeft -= free;
                    quantity -= free;
                }
                if (quantity > 0) {
                    items.add(OrderItem.ticket(line.ticketType(), line.visitorGroup(), quantity,
                            gateDiscount(line.visitorGroup(), studentPolicy)));
                }
            } else if (line.isCategory(TicketCategory.TRAIN)) {
                items.add(OrderItem.ticket(line.ticketType(), line.visitorGroup(), line.quantity(),
                        policy.getTrainDiscountPercent()));
            } else {
                items.add(OrderItem.ticket(line.ticketType(), line.visitorGroup(), line.quantity(), BigDecimal.ZERO));
            }
        }
        return items;
    }

    private BigDecimal gateDiscount(VisitorGroup visitorGroup, boolean studentPolicy) {
        return switch (visitorGroup) {
            case BENEFICIARY -> policy.getBeneficiaryDiscountPercent();
            case SUPPORT_STAFF -> policy.getStaffDiscountPercent();
            case STUDENT -> policy.getVisitorDiscountPercent();
            default -> studentPolicy ? BigDecimal.ZERO : policy.getVisitorDiscountPercent();
        };
    }

    private static boolean isAccompanyingAdult(VisitorGroup visitorGroup) {
        return visitorGroup == VisitorGroup.ADULT || visitorGroup == VisitorGroup.TEACHER;
    }

    private static int students(List<PricingLine> lines) {
        return lines.stream()
                .filter(line -> line.isCategory(TicketCategory.GATE) && line.visitorGroup() == VisitorGroup.STUDENT)
                .mapToInt(PricingLine::quantity)
                .sum();
    }
}
