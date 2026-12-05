package com.zoopass.ticket;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;

/**
 * An e-ticket: one QR code for one paid transaction, admitting {@code totalEntries} people in total
 * (up to 4 per scan, checked at the gate in week 4).
 *
 * <p>The order is referenced by id only: the order entities belong to the orders module, developed in
 * parallel. The database enforces the foreign key.
 */
@Entity
@Table(name = "tickets")
public class Ticket {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "order_id", nullable = false)
    private Long orderId;

    /** Random, unguessable value encoded in the QR; it is the only thing the gate scanner reads. */
    @Column(name = "qr_token", nullable = false, unique = true, length = 64)
    private String qrToken;

    @Column(name = "holder_name", length = 120)
    private String holderName;

    @Column(name = "total_entries", nullable = false)
    private int totalEntries;

    @Column(name = "used_entries", nullable = false)
    private int usedEntries;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private TicketStatus status = TicketStatus.ACTIVE;

    @Column(name = "valid_from", nullable = false)
    private LocalDate validFrom;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "issued_at", nullable = false)
    private Instant issuedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Ticket() {
        // for JPA
    }

    public Ticket(Long orderId, String qrToken, String holderName, int totalEntries, LocalDate validFrom,
                  Instant issuedAt, Instant expiresAt) {
        this.orderId = orderId;
        this.qrToken = qrToken;
        this.holderName = holderName;
        this.totalEntries = totalEntries;
        this.validFrom = validFrom;
        this.issuedAt = issuedAt;
        this.expiresAt = expiresAt;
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

    /**
     * Status as of {@code now}: an ACTIVE ticket past its expiry reads as EXPIRED even before the
     * nightly job (week 4) has updated the row.
     */
    public TicketStatus effectiveStatus(Instant now) {
        return status == TicketStatus.ACTIVE && !now.isBefore(expiresAt) ? TicketStatus.EXPIRED : status;
    }

    public int remainingEntries() {
        return totalEntries - usedEntries;
    }

    /**
     * Uses {@code people} entries at the gate; the ticket becomes USED when none are left. The caller
     * checks the business rules first (status, dates, people per scan) and holds the row lock.
     */
    public void admit(int people) {
        if (people < 1 || people > remainingEntries()) {
            throw new IllegalArgumentException("Cannot admit " + people + " of " + remainingEntries() + " entries");
        }
        usedEntries += people;
        if (usedEntries == totalEntries) {
            status = TicketStatus.USED;
        }
    }

    public Long getId() {
        return id;
    }

    public Long getOrderId() {
        return orderId;
    }

    public String getQrToken() {
        return qrToken;
    }

    public String getHolderName() {
        return holderName;
    }

    public int getTotalEntries() {
        return totalEntries;
    }

    public int getUsedEntries() {
        return usedEntries;
    }

    public TicketStatus getStatus() {
        return status;
    }

    public LocalDate getValidFrom() {
        return validFrom;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }

    public Instant getIssuedAt() {
        return issuedAt;
    }
}
