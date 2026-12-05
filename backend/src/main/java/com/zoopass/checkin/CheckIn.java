package com.zoopass.checkin;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/** One QR scan at a gate (table {@code check_ins}). Rows are never changed after they are written. */
@Entity
@Table(name = "check_ins")
public class CheckIn {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "ticket_id", nullable = false, updatable = false)
    private Long ticketId;

    /** The employee who scanned; null if that account was later deleted. */
    @Column(name = "staff_id", updatable = false)
    private Long staffId;

    @Column(name = "people_count", nullable = false, updatable = false)
    private short peopleCount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20, updatable = false)
    private Gate gate;

    @Column(name = "scanned_at", nullable = false, updatable = false)
    private Instant scannedAt;

    protected CheckIn() {
        // for JPA
    }

    public CheckIn(Long ticketId, Long staffId, int peopleCount, Gate gate, Instant scannedAt) {
        this.ticketId = ticketId;
        this.staffId = staffId;
        this.peopleCount = (short) peopleCount;
        this.gate = gate;
        this.scannedAt = scannedAt;
    }

    public Long getId() {
        return id;
    }

    public Long getTicketId() {
        return ticketId;
    }

    public Long getStaffId() {
        return staffId;
    }

    public int getPeopleCount() {
        return peopleCount;
    }

    public Gate getGate() {
        return gate;
    }

    public Instant getScannedAt() {
        return scannedAt;
    }
}
