package com.zoopass.ticket.dto;

import com.zoopass.ticket.Ticket;
import com.zoopass.ticket.TicketStatus;
import java.time.Instant;
import java.time.LocalDate;

/**
 * An e-ticket as returned by the API. The QR token itself is not included: the QR image is fetched
 * from {@code qrImageUrl}, which checks that the caller may see it.
 *
 * @param status          effective status (an ACTIVE ticket past its expiry is reported as EXPIRED)
 * @param remainingEntries people who can still enter with this ticket
 * @param maxPeoplePerScan people admitted by one scan at the gate
 */
public record TicketResponse(
        Long id,
        Long orderId,
        String holderName,
        int totalEntries,
        int usedEntries,
        int remainingEntries,
        int maxPeoplePerScan,
        TicketStatus status,
        LocalDate validFrom,
        Instant expiresAt,
        Instant issuedAt,
        String qrImageUrl) {

    public static TicketResponse from(Ticket ticket, Instant now, int maxPeoplePerScan) {
        return new TicketResponse(ticket.getId(), ticket.getOrderId(), ticket.getHolderName(),
                ticket.getTotalEntries(), ticket.getUsedEntries(), ticket.getTotalEntries() - ticket.getUsedEntries(),
                maxPeoplePerScan, ticket.effectiveStatus(now), ticket.getValidFrom(), ticket.getExpiresAt(),
                ticket.getIssuedAt(), "/api/v1/tickets/" + ticket.getId() + "/qr");
    }
}
