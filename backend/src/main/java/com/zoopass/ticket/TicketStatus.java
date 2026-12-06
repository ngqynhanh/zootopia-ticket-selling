package com.zoopass.ticket;

/** Life cycle of an e-ticket. */
public enum TicketStatus {
    /** Can still be scanned at the gate. */
    ACTIVE,
    /** Every entry has been used. */
    USED,
    /** Past its validity (30 days after issue). */
    EXPIRED,
    /** Cancelled by staff (e.g. order cancelled). */
    REVOKED
}
