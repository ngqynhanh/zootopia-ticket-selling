package com.zoopass.common.entity;

import com.zoopass.catalog.TicketCategory;
import com.zoopass.catalog.TicketType;
import jakarta.persistence.*;
import java.math.BigDecimal;

@Entity
@Table(name = "order_items")
public class OrderItem extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id")
    private Order order;

    @Column(name = "ticket_type_id", nullable = false)
    private Long ticketTypeId;

    @Column(name = "ticket_code", nullable = false, length = 40)
    private String ticketCode;

    @Column(name = "ticket_name", nullable = false, length = 120)
    private String ticketName;

    @Column(name = "unit_price", nullable = false, precision = 12, scale = 2)
    private BigDecimal unitPrice;

    @Column(nullable = false)
    private int quantity;

    @Column(name = "line_total", nullable = false, precision = 12, scale = 2)
    private BigDecimal lineTotal;

    @Column(nullable = false)
    private int entries;

    protected OrderItem() {}

    public OrderItem(Order order, TicketType type, int quantity) {
        this.order = order;
        this.ticketTypeId = type.getId();
        this.ticketCode = type.getCode();
        this.ticketName = type.getName();
        this.unitPrice = type.getPrice();
        this.quantity = quantity;
        this.lineTotal = type.getPrice().multiply(BigDecimal.valueOf(quantity));
        this.entries = type.getCategory() == TicketCategory.SERVICE
                ? 0 : quantity * type.getEntriesPerUnit();
    }

    public Long getTicketTypeId() { return ticketTypeId; }
    public String getTicketCode() { return ticketCode; }
    public String getTicketName() { return ticketName; }
    public BigDecimal getUnitPrice() { return unitPrice; }
    public int getQuantity() { return quantity; }
    public BigDecimal getLineTotal() { return lineTotal; }
    public int getEntries() { return entries; }
}
