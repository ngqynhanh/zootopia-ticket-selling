package com.zoopass.common.entity;


import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "e_tickets")
public class ETicket extends BaseEntity {

    @Column(name = "order_id", nullable = false, unique = true)
    private Long orderId;

    @Column(nullable = false, unique = true, length = 64)
    private String token;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "total_entries", nullable = false)
    private int totalEntries;

    @Column(name = "entries_remaining", nullable = false)
    private int entriesRemaining;

    protected ETicket() {}

    public ETicket(Long orderId, String token, Instant expiresAt, int totalEntries) {
        this.orderId = orderId;
        this.token = token;
        this.expiresAt = expiresAt;
        this.totalEntries = totalEntries;
        this.entriesRemaining = totalEntries;
    }

    public void consume(int people) { entriesRemaining -= people; }

    public Long getOrderId() { return orderId; }
    public String getToken() { return token; }
    public Instant getExpiresAt() { return expiresAt; }
    public int getTotalEntries() { return totalEntries; }
    public int getEntriesRemaining() { return entriesRemaining; }
}

