package com.zoopass.order;

import com.zoopass.catalog.Combo;
import com.zoopass.catalog.TicketType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;

/**
 * One line of an order (table {@code order_items}): either a ticket type or a combo, with the price
 * copied at purchase time so later catalog price changes do not alter past orders.
 *
 * <p>Not a {@link com.zoopass.common.entity.BaseEntity}: this table has no created_by/updated_by.
 */
@Entity
@Table(name = "order_items")
public class OrderItem {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false)
    private Order order;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ticket_type_id")
    private TicketType ticketType;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "combo_id")
    private Combo combo;

    @Enumerated(EnumType.STRING)
    @Column(name = "visitor_group", nullable = false, length = 20)
    private VisitorGroup visitorGroup;

    @Column(nullable = false)
    private int quantity;

    @Column(name = "unit_price", nullable = false, precision = 12, scale = 2)
    private BigDecimal unitPrice;

    @Column(name = "discount_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal discountPercent;

    @Column(name = "line_total", nullable = false, precision = 12, scale = 2)
    private BigDecimal lineTotal;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected OrderItem() {
        // for JPA
    }

    private OrderItem(TicketType ticketType, Combo combo, BigDecimal unitPrice, VisitorGroup visitorGroup,
                      int quantity, BigDecimal discountPercent) {
        this.ticketType = ticketType;
        this.combo = combo;
        this.unitPrice = unitPrice;
        this.visitorGroup = visitorGroup;
        this.quantity = quantity;
        this.discountPercent = discountPercent;
        BigDecimal gross = unitPrice.multiply(BigDecimal.valueOf(quantity));
        BigDecimal discount = gross.multiply(discountPercent).divide(HUNDRED, 0, RoundingMode.HALF_UP);
        this.lineTotal = gross.subtract(discount);
    }

    public static OrderItem ticket(TicketType type, VisitorGroup visitorGroup, int quantity, BigDecimal discountPercent) {
        return new OrderItem(type, null, type.getPrice(), visitorGroup, quantity, discountPercent);
    }

    public static OrderItem combo(Combo combo, int quantity) {
        return new OrderItem(null, combo, combo.getPrice(), VisitorGroup.GENERAL, quantity, BigDecimal.ZERO);
    }

    void attachTo(Order order) {
        this.order = order;
    }

    /** Price before discount: unit price × quantity. */
    public BigDecimal grossAmount() {
        return unitPrice.multiply(BigDecimal.valueOf(quantity));
    }

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
        updatedAt = createdAt;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public TicketType getTicketType() {
        return ticketType;
    }

    public Combo getCombo() {
        return combo;
    }

    public VisitorGroup getVisitorGroup() {
        return visitorGroup;
    }

    public int getQuantity() {
        return quantity;
    }

    public BigDecimal getUnitPrice() {
        return unitPrice;
    }

    public BigDecimal getDiscountPercent() {
        return discountPercent;
    }

    public BigDecimal getLineTotal() {
        return lineTotal;
    }
}
