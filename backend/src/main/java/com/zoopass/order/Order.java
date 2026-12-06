package com.zoopass.order;

import com.zoopass.common.entity.BaseEntity;
import com.zoopass.common.exception.BusinessRuleException;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * An order (table {@code orders}). Amounts are always computed on the server from the catalog and the
 * group policy, never taken from the request. The status only changes through {@link #moveTo}, which
 * enforces {@link OrderStatus#next()}.
 */
@Entity
@Table(name = "orders")
public class Order extends BaseEntity {

    @Column(name = "order_code", nullable = false, unique = true, length = 20)
    private String orderCode;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Enumerated(EnumType.STRING)
    @Column(name = "order_type", nullable = false, length = 15)
    private OrderType orderType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 25)
    private OrderStatus status;

    @Column(name = "visit_date", nullable = false)
    private LocalDate visitDate;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal subtotal = BigDecimal.ZERO;

    @Column(name = "discount_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal discountAmount = BigDecimal.ZERO;

    @Column(name = "total_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal totalAmount = BigDecimal.ZERO;

    @Column(name = "paid_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal paidAmount = BigDecimal.ZERO;

    @Column(name = "contact_email", nullable = false)
    private String contactEmail;

    @Column(name = "contact_phone", length = 20)
    private String contactPhone;

    @Column(length = 500)
    private String note;

    @Column(name = "policy_accepted_at")
    private Instant policyAcceptedAt;

    @Column(name = "payment_deadline")
    private Instant paymentDeadline;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "cancel_reason", length = 300)
    private String cancelReason;

    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("id")
    private List<OrderItem> items = new ArrayList<>();

    protected Order() {
        // for JPA
    }

    public Order(String orderCode, Long userId, OrderType orderType, OrderStatus initialStatus, LocalDate visitDate,
                 String contactEmail, String contactPhone, String note, Instant policyAcceptedAt) {
        this.orderCode = orderCode;
        this.userId = userId;
        this.orderType = orderType;
        this.status = initialStatus;
        this.visitDate = visitDate;
        this.contactEmail = contactEmail;
        this.contactPhone = contactPhone;
        this.note = note;
        this.policyAcceptedAt = policyAcceptedAt;
    }

    /** Adds a priced line and updates the totals. */
    public void addItem(OrderItem item) {
        item.attachTo(this);
        items.add(item);
        subtotal = subtotal.add(item.grossAmount());
        discountAmount = discountAmount.add(item.grossAmount().subtract(item.getLineTotal()));
        totalAmount = subtotal.subtract(discountAmount);
    }

    /**
     * The only way to change the status after creation.
     *
     * @return the previous status
     * @throws BusinessRuleException if the transition is not allowed
     */
    public OrderStatus moveTo(OrderStatus target, Instant now) {
        if (!status.canMoveTo(target)) {
            throw new BusinessRuleException("Không thể chuyển đơn từ " + status + " sang " + target);
        }
        OrderStatus previous = status;
        status = target;
        if (target == OrderStatus.CANCELLED) {
            cancelledAt = now;
        }
        return previous;
    }

    public void setCancelReason(String cancelReason) {
        this.cancelReason = cancelReason;
    }

    /** Records money received (mock payment until a gateway is integrated). */
    public void recordPayment(BigDecimal newPaidAmount) {
        if (newPaidAmount.compareTo(totalAmount) > 0) {
            throw new IllegalArgumentException("Paid amount exceeds the total");
        }
        this.paidAmount = newPaidAmount;
    }

    public void setPaymentDeadline(Instant paymentDeadline) {
        this.paymentDeadline = paymentDeadline;
    }

    public boolean isPaymentOverdue(Instant now) {
        return status == OrderStatus.PENDING_PAYMENT && paymentDeadline != null && now.isAfter(paymentDeadline);
    }

    public String getOrderCode() {
        return orderCode;
    }

    public Long getUserId() {
        return userId;
    }

    public OrderType getOrderType() {
        return orderType;
    }

    public OrderStatus getStatus() {
        return status;
    }

    public LocalDate getVisitDate() {
        return visitDate;
    }

    public BigDecimal getSubtotal() {
        return subtotal;
    }

    public BigDecimal getDiscountAmount() {
        return discountAmount;
    }

    public BigDecimal getTotalAmount() {
        return totalAmount;
    }

    public BigDecimal getPaidAmount() {
        return paidAmount;
    }

    public String getContactEmail() {
        return contactEmail;
    }

    public String getContactPhone() {
        return contactPhone;
    }

    public String getNote() {
        return note;
    }

    public Instant getPolicyAcceptedAt() {
        return policyAcceptedAt;
    }

    public Instant getPaymentDeadline() {
        return paymentDeadline;
    }

    public Instant getCancelledAt() {
        return cancelledAt;
    }

    public String getCancelReason() {
        return cancelReason;
    }

    public List<OrderItem> getItems() {
        return Collections.unmodifiableList(items);
    }
}
