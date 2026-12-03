package com.zoopass.catalog;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.client.j2se.MatrixToImageWriter;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.zoopass.catalog.dto.OrderRequest;
import com.zoopass.catalog.dto.OrderResponse;
import com.zoopass.catalog.dto.ScanRequest;
import com.zoopass.catalog.dto.TicketResponse;
import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.entity.ETicket;
import com.zoopass.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.data.domain.Pageable;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;

@RestController
@RequestMapping("/api/orders")
public class OrderController {
    public static OrderService orders;
    public static OrderDocumentService documents;
    public static ETicketService eTickets;
    @PostMapping
    public OrderResponse create(@Valid @RequestBody OrderRequest req, @AuthenticationPrincipal CurrentUser u) {
        return orders.create(req, u.id());
    }

    @PostMapping("/{id}/documents")
    public void upload(@PathVariable Long id, @RequestParam MultipartFile file,
                       @AuthenticationPrincipal CurrentUser u) throws IOException {
        documents.upload(id, u.id(), file);
    }

    @PostMapping("/{id}/pay")
    public OrderResponse pay(@PathVariable Long id, @AuthenticationPrincipal CurrentUser u) {
        return orders.pay(id, u.id());
    }

    @PostMapping("/{id}/cancel")
    public OrderResponse cancel(@PathVariable Long id, @AuthenticationPrincipal CurrentUser u) {
        return orders.cancel(id, u.id());
    }

    // staff
    @PreAuthorize("hasAnyRole('STAFF','MANAGER')")
    @GetMapping("/review")
    public PageResponse<OrderResponse> queue(Pageable p) { return orders.reviewQueue(p); }

    @PreAuthorize("hasAnyRole('STAFF','MANAGER')")
    @PostMapping("/{id}/approve")
    public OrderResponse approve(@PathVariable Long id) { return orders.review(id, true); }

    @PreAuthorize("hasAnyRole('STAFF','MANAGER')")
    @PostMapping("/{id}/reject")
    public OrderResponse reject(@PathVariable Long id) { return orders.review(id, false); }

    @GetMapping("/{id}/ticket")
    public TicketResponse ticket(@PathVariable Long id, @AuthenticationPrincipal CurrentUser u) {
        return TicketResponse.from(eTickets.getOwned(id, u.id()));
    }

    @GetMapping(value = "/{id}/ticket/qr", produces = MediaType.IMAGE_PNG_VALUE)
    public byte[] qr(@PathVariable Long id, @AuthenticationPrincipal CurrentUser u) throws Exception {
        String token = eTickets.getOwned(id, u.id()).getToken();
        BitMatrix matrix = new QRCodeWriter().encode(token, BarcodeFormat.QR_CODE, 300, 300);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        MatrixToImageWriter.writeToStream(matrix, "PNG", out);
        return out.toByteArray();
    }

}