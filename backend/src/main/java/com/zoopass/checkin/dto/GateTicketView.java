package com.zoopass.checkin.dto;

import com.zoopass.ticket.TicketStatus;
import java.time.Instant;
import java.time.LocalDate;

/**
 * What the gate staff sees after scanning a QR: whose ticket it is, how many people may still enter
 * and, when they cannot, why.
 *
 * @param canEnter whether at least one person can enter now
 * @param reason   why nobody can enter (null when {@code canEnter})
 */
public record GateTicketView(
        Long ticketId,
        String orderCode,
        String holderName,
        int totalEntries,
        int usedEntries,
        int remainingEntries,
        int maxPeoplePerScan,
        TicketStatus status,
        LocalDate validFrom,
        Instant expiresAt,
        boolean canEnter,
        String reason) {
}
