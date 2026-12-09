package com.zoopass.ticket;

import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.web.PageRequests;
import com.zoopass.security.CurrentUser;
import com.zoopass.ticket.dto.TicketResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.Set;
import org.springframework.data.domain.Sort;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** E-tickets (all endpoints require login). */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "E-tickets", description = "QR e-tickets of paid orders")
public class TicketController {

    private static final Set<String> SORT_FIELDS = Set.of("issuedAt", "validFrom", "expiresAt");

    private final TicketQueryService queries;
    private final TicketService ticketService;

    public TicketController(TicketQueryService queries, TicketService ticketService) {
        this.queries = queries;
        this.ticketService = ticketService;
    }

    @Operation(summary = "My e-tickets, newest first (optional status and order filters)")
    @GetMapping("/tickets/me")
    public PageResponse<TicketResponse> mine(@AuthenticationPrincipal CurrentUser user,
                                             @RequestParam(required = false) TicketStatus status,
                                             @RequestParam(required = false) Long orderId,
                                             @RequestParam(defaultValue = "0") int page,
                                             @RequestParam(defaultValue = "10") int size,
                                             @RequestParam(required = false) List<String> sort) {
        return queries.mine(user, status, orderId,
                PageRequests.of(page, size, sort, SORT_FIELDS, Sort.by(Sort.Order.desc("issuedAt"))));
    }

    @Operation(summary = "One e-ticket (owner or staff)")
    @GetMapping("/tickets/{id}")
    public TicketResponse get(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        return queries.get(user, id);
    }

    @Operation(summary = "QR code image of an e-ticket (PNG, owner or staff); size 100-1000 px")
    @GetMapping(path = "/tickets/{id}/qr", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> qr(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id,
                                     @RequestParam(defaultValue = "300") int size) {
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_PNG)
                // Whoever holds the image can enter: never keep it in shared caches.
                .cacheControl(CacheControl.noStore())
                .body(queries.qrPng(user, id, size));
    }

    @Operation(summary = "Send the e-ticket email again (owner, active tickets)")
    @PostMapping("/tickets/{id}/resend-email")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void resend(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        queries.resendEmail(user, id);
    }

    @Operation(summary = "Issue the e-ticket of a paid/confirmed order (staff; idempotent). "
            + "Normally called automatically by the order state machine.")
    @PostMapping("/orders/{orderId}/tickets")
    @PreAuthorize("hasAnyRole('STAFF','MANAGER','ADMIN')")
    public TicketResponse issue(@PathVariable Long orderId) {
        return ticketService.issueTickets(orderId);
    }
}
