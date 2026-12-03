package com.zoopass.catalog.dto;

import com.zoopass.common.entity.ETicket;

import java.time.Instant;

public record TicketResponse(String token, Instant expiresAt, int totalEntries, int entriesRemaining) {
    public static TicketResponse from(ETicket t) {
        return new TicketResponse(t.getToken(), t.getExpiresAt(), t.getTotalEntries(), t.getEntriesRemaining());
    }
}
