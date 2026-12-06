package com.zoopass.order.dto;

import com.zoopass.order.Order;
import com.zoopass.order.OrderItem;
import com.zoopass.order.OrderStatus;
import com.zoopass.order.OrderType;
import com.zoopass.order.VisitorGroup;
import com.zoopass.order.group.GroupBooking;
import com.zoopass.order.group.GroupCategory;
import com.zoopass.order.group.VerificationStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * An order as the customer and staff see it.
 *
 * @param nextPayment what {@code POST /orders/{id}/pay} will charge now: the full amount for individual
 *                    orders, the deposit and then the balance for groups; 0 when nothing is payable
 * @param group       group details; null for individual orders
 */
public record OrderResponse(
        Long id,
        String orderCode,
        OrderType type,
        OrderStatus status,
        LocalDate visitDate,
        List<Item> items,
        BigDecimal subtotal,
        BigDecimal discountAmount,
        BigDecimal totalAmount,
        BigDecimal paidAmount,
        BigDecimal nextPayment,
        String contactEmail,
        String contactPhone,
        String note,
        Instant paymentDeadline,
        Instant cancelledAt,
        String cancelReason,
        Instant createdAt,
        Group group) {

    public record Item(Long id, String code, String name, String category, VisitorGroup visitorGroup, int quantity,
                       BigDecimal unitPrice, BigDecimal discountPercent, BigDecimal lineTotal) {

        static Item from(OrderItem item) {
            boolean ticket = item.getTicketType() != null;
            return new Item(item.getId(),
                    ticket ? item.getTicketType().getCode() : item.getCombo().getCode(),
                    ticket ? item.getTicketType().getName() : item.getCombo().getName(),
                    ticket ? item.getTicketType().getCategory().name() : "COMBO",
                    item.getVisitorGroup(), item.getQuantity(), item.getUnitPrice(), item.getDiscountPercent(),
                    item.getLineTotal());
        }
    }

    public record Group(Long id, GroupCategory category, String policyName, String organizationName,
                        String organizationAddress, String contactName, String contactPhone, int totalVisitors,
                        int guideCount, String guideLanguage, boolean usesTrain, BigDecimal depositAmount,
                        VerificationStatus verificationStatus, Instant reviewedAt, String rejectReason) {

        static Group from(GroupBooking booking) {
            return new Group(booking.getId(), booking.getPolicy().getGroupCategory(), booking.getPolicy().getName(),
                    booking.getOrganizationName(), booking.getOrganizationAddress(), booking.getContactName(),
                    booking.getContactPhone(), booking.getTotalVisitors(), booking.getGuideCount(),
                    booking.getGuideLanguage(), booking.isUsesTrain(), booking.getDepositAmount(),
                    booking.getVerificationStatus(), booking.getReviewedAt(), booking.getRejectReason());
        }
    }

    /** @param booking the order's group booking, or null for an individual order */
    public static OrderResponse from(Order order, GroupBooking booking) {
        return new OrderResponse(order.getId(), order.getOrderCode(), order.getOrderType(), order.getStatus(),
                order.getVisitDate(), order.getItems().stream().map(Item::from).toList(), order.getSubtotal(),
                order.getDiscountAmount(), order.getTotalAmount(), order.getPaidAmount(),
                nextPayment(order, booking), order.getContactEmail(), order.getContactPhone(), order.getNote(),
                order.getPaymentDeadline(), order.getCancelledAt(), order.getCancelReason(), order.getCreatedAt(),
                booking == null ? null : Group.from(booking));
    }

    /** Amount the next payment step charges, derived from the status. */
    public static BigDecimal nextPayment(Order order, GroupBooking booking) {
        return switch (order.getStatus()) {
            case PENDING_PAYMENT, CONFIRMED -> order.getTotalAmount().subtract(order.getPaidAmount());
            case APPROVED, AWAITING_DEPOSIT -> booking == null ? BigDecimal.ZERO : booking.getDepositAmount();
            default -> BigDecimal.ZERO;
        };
    }
}
