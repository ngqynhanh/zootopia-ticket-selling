package com.zoopass.checkin.dto;

import com.zoopass.checkin.CheckIn;
import com.zoopass.checkin.Gate;
import java.time.Instant;

/** One gate scan as returned by the API. */
public record CheckInResponse(
        Long id,
        Long ticketId,
        Long staffId,
        int peopleCount,
        Gate gate,
        String gateLabel,
        Instant scannedAt) {

    public static CheckInResponse from(CheckIn checkIn) {
        return new CheckInResponse(checkIn.getId(), checkIn.getTicketId(), checkIn.getStaffId(),
                checkIn.getPeopleCount(), checkIn.getGate(), checkIn.getGate().label(), checkIn.getScannedAt());
    }
}
