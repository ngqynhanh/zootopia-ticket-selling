package com.zoopass.common.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

@Entity
@Table(name = "order_documents")
public class OrderDocument extends BaseEntity {
    @Column(name = "order_id", nullable = false) private Long orderId;
    @Column(name = "original_name", nullable = false) private String originalName;
    @Column(name = "stored_name", nullable = false, length = 80) private String storedName;
    @Column(name = "content_type", nullable = false, length = 50) private String contentType;
    @Column(name = "size_bytes", nullable = false) private long sizeBytes;

    protected OrderDocument() {}
    public OrderDocument(Long orderId, String originalName, String storedName, String contentType, long sizeBytes) {
        this.orderId = orderId; this.originalName = originalName; this.storedName = storedName;
        this.contentType = contentType; this.sizeBytes = sizeBytes;
    }
    public Long getOrderId() { return orderId; }
    public String getOriginalName() { return originalName; }
    public String getStoredName() { return storedName; }
}


