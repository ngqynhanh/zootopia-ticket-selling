package com.zoopass.verification;

import com.zoopass.security.CurrentUser;
import com.zoopass.verification.dto.VerificationResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Proof documents for group bookings (all endpoints require login). */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "Proof documents", description = "Upload and review of group-booking proof documents")
public class VerificationController {

    private final VerificationService service;

    public VerificationController(VerificationService service) {
        this.service = service;
    }

    @Operation(summary = "Upload a proof document (multipart: file, documentType) to your own group booking")
    @PostMapping(path = "/group-bookings/{groupBookingId}/documents", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<VerificationResponse> upload(@AuthenticationPrincipal CurrentUser user,
                                                       @PathVariable Long groupBookingId,
                                                       @RequestPart("file") MultipartFile file,
                                                       @RequestParam DocumentType documentType) {
        VerificationResponse created = service.upload(user, groupBookingId, documentType, file);
        return ResponseEntity.created(URI.create("/api/v1/verifications/" + created.id())).body(created);
    }

    @Operation(summary = "List the documents of a group booking (owner or staff)")
    @GetMapping("/group-bookings/{groupBookingId}/documents")
    public List<VerificationResponse> list(@AuthenticationPrincipal CurrentUser user,
                                           @PathVariable Long groupBookingId) {
        return service.listForBooking(user, groupBookingId);
    }

    @Operation(summary = "Get one document's details (owner or staff)")
    @GetMapping("/verifications/{id}")
    public VerificationResponse get(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        return service.get(user, id);
    }

    @Operation(summary = "View or download the file (owner or staff); never cached")
    @GetMapping("/verifications/{id}/file")
    public ResponseEntity<Resource> file(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        VerificationService.FileDownload download = service.download(user, id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(download.mimeType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
                        .filename(download.fileName(), StandardCharsets.UTF_8).build().toString())
                // Personal documents must not stay in shared or proxy caches.
                .cacheControl(CacheControl.noStore())
                .body(download.resource());
    }

    @Operation(summary = "Delete your own document while it is still pending")
    @DeleteMapping("/verifications/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        service.delete(user, id);
    }
}
