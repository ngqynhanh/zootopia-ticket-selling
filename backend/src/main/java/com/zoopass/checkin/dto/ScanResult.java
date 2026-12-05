package com.zoopass.checkin.dto;

/**
 * Result of a successful scan.
 *
 * @param checkIn the scan just recorded
 * @param ticket  the ticket after the scan (remaining entries, status)
 */
public record ScanResult(CheckInResponse checkIn, GateTicketView ticket) {
}
