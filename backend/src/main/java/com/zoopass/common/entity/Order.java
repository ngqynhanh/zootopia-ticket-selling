package com.zoopass.common.entity;

import com.zoopass.catalog.GroupCategory;
import com.zoopass.catalog.OrderStatus;
import com.zoopass.common.exception.ConflictException;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "orders")
public class Order extends BaseEntity {

    private static final BigDecimal DEPOSIT_RATE = new BigDecimal("0.30");

    @Column(nullable = false, unique = true, length = 20)
    private String code;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "visit_date", nullable = false)
    private LocalDate visitDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private OrderStatus status = OrderStatus.PENDING_PAYMENT;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal total = BigDecimal.ZERO;

    // group booking (all null for individual orders)
    @Enumerated(EnumType.STRING)
    @Column(name = "group_category", length = 20)
    private GroupCategory groupCategory;

    @Column(length = 150)
    private String organization;

    private Integer visitors;
    private Integer guides;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal discount = BigDecimal.ZERO;

    @Column(precision = 12, scale = 2)
    private BigDecimal deposit;

    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<OrderItem> items = new ArrayList<>();

    protected Order() {}

    public Order(String code, Long userId, LocalDate visitDate) {
        this.code = code;
        this.userId = userId;
        this.visitDate = visitDate;
    }

    public void addItem(OrderItem item) {
        items.add(item);
        total = total.add(item.getLineTotal());
    }

    /** Call after all items are added. */
    public void applyGroup(GroupCategory category, String organization,
                           int visitors, int guides, BigDecimal discount) {
        this.groupCategory = category;
        this.organization = organization;
        this.visitors = visitors;
        this.guides = guides;
        this.discount = discount;
        this.total = total.subtract(discount);
        this.deposit = total.multiply(DEPOSIT_RATE).setScale(2, RoundingMode.HALF_UP);
        this.status = OrderStatus.PENDING_REVIEW; // initial state, not a transition
    }

    /** The only way to change status after creation. */
    public void transitionTo(OrderStatus target) {
        if (!status.next().contains(target)) {
            throw new ConflictException("Không thể chuyển đơn từ " + status + " sang " + target);
        }
        status = target;
    }

    public boolean isGroup() { return groupCategory != null; }

    public int totalEntries() {
        return items.stream().mapToInt(OrderItem::getEntries).sum();
    }

    public String getCode() { return code; }
    public Long getUserId() { return userId; }
    public LocalDate getVisitDate() { return visitDate; }
    public OrderStatus getStatus() { return status; }
    public BigDecimal getTotal() { return total; }
    public GroupCategory getGroupCategory() { return groupCategory; }
    public String getOrganization() { return organization; }
    public Integer getVisitors() { return visitors; }
    public Integer getGuides() { return guides; }
    public BigDecimal getDiscount() { return discount; }
    public BigDecimal getDeposit() { return deposit; }
    public List<OrderItem> getItems() { return items; }
}
