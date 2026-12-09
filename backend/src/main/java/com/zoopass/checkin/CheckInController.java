package com.zoopass.checkin;

import com.zoopass.checkin.dto.CheckInRequests.LookupRequest;
import com.zoopass.checkin.dto.CheckInRequests.ScanRequest;
import com.zoopass.checkin.dto.CheckInResponse;
import com.zoopass.checkin.dto.GateTicketView;
import com.zoopass.checkin.dto.ScanResult;
import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.web.PageRequests;
import com.zoopass.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Gate check-in: staff scan e-ticket QR codes at the zoo gates. */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "Gate check-in", description = "Scanning e-tickets at the gates")
public class CheckInController {

    private static final Set<String> SORT_FIELDS = Set.of("scannedAt", "peopleCount");

    private final CheckInService service;

    public CheckInController(CheckInService service) {
        this.service = service;
    }

    @Operation(summary = "Read a scanned QR without using it: holder, entries left, and whether it can enter (staff)")
    @PostMapping("/check-ins/lookup")
    @PreAuthorize("hasAnyRole('STAFF','MANAGER','ADMIN')")
    public GateTicketView lookup(@Valid @RequestBody LookupRequest request) {
        return service.lookup(request.code());
    }

    @Operation(summary = "Admit 1-4 people with a scanned QR at a gate (staff)")
    @PostMapping("/check-ins")
    @PreAuthorize("hasAnyRole('STAFF','MANAGER','ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    public ScanResult scan(@AuthenticationPrincipal CurrentUser staff, @Valid @RequestBody ScanRequest request) {
        return service.scan(staff, request);
    }

    @Operation(summary = "Search gate scans by gate, staff, ticket and Vietnam date range (staff)")
    @GetMapping("/check-ins")
    @PreAuthorize("hasAnyRole('STAFF','MANAGER','ADMIN')")
    public PageResponse<CheckInResponse> search(
            @RequestParam(required = false) Gate gate,
            @RequestParam(required = false) Long staffId,
            @RequestParam(required = false) Long ticketId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) List<String> sort) {
        return service.search(gate, staffId, ticketId, from, to,
                PageRequests.of(page, size, sort, SORT_FIELDS, Sort.by(Sort.Order.desc("scannedAt"))));
    }

    @Operation(summary = "Scans of one e-ticket, newest first (owner or staff)")
    @GetMapping("/tickets/{ticketId}/check-ins")
    public List<CheckInResponse> history(@AuthenticationPrincipal CurrentUser user, @PathVariable Long ticketId) {
        return service.history(user, ticketId);
    }

    @Operation(summary = "The zoo gates where tickets can be scanned")
    @GetMapping("/check-ins/gates")
    @PreAuthorize("hasAnyRole('STAFF','MANAGER','ADMIN')")
    public List<GateOption> gates() {
        return Arrays.stream(Gate.values()).map(g -> new GateOption(g, g.label())).toList();
    }

    /** A gate for the scanner's gate picker. */
    public record GateOption(Gate code, String label) {
    }
}
