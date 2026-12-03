package com.zoopass.catalog;

import com.zoopass.catalog.dto.ScanRequest;
import com.zoopass.catalog.dto.TicketResponse;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

public class TicketController {
    public static ETicketService eTickets;
    @PreAuthorize("hasAnyRole('STAFF','MANAGER')")
    @PostMapping("/api/tickets/scan")
    public TicketResponse scan(@Valid @RequestBody ScanRequest req) { return eTickets.scan(req); }
}
