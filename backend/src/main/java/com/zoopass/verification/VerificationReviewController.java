package com.zoopass.verification;

import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.web.PageRequests;
import com.zoopass.security.CurrentUser;
import com.zoopass.verification.dto.QueueItem;
import com.zoopass.verification.dto.ReviewRequests;
import com.zoopass.verification.dto.VerificationResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Set;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Staff review queue for proof documents (STAFF, MANAGER, ADMIN). */
@RestController
@RequestMapping("/api/v1/verifications")
@Tag(name = "Proof documents")
@PreAuthorize("hasAnyRole('STAFF','MANAGER','ADMIN')")
public class VerificationReviewController {

    private static final Set<String> SORT_FIELDS = Set.of("createdAt", "documentType", "reviewedAt");

    private final VerificationReviewService service;

    public VerificationReviewController(VerificationReviewService service) {
        this.service = service;
    }

    @Operation(summary = "Review queue: pending documents, oldest first. Filters: status, documentType, "
            + "groupBookingId, uploadedBy, from, to")
    @GetMapping
    public PageResponse<QueueItem> queue(ReviewRequests.QueueSearch search,
                                         @RequestParam(defaultValue = "0") int page,
                                         @RequestParam(defaultValue = "20") int size,
                                         @RequestParam(required = false) List<String> sort) {
        return service.queue(search, PageRequests.of(page, size, sort, SORT_FIELDS,
                Sort.by(Sort.Order.asc("createdAt"), Sort.Order.asc("id"))));
    }

    @Operation(summary = "Approve or reject a pending document ({approved, note}; note required to reject)")
    @PatchMapping("/{id}/review")
    public VerificationResponse review(@AuthenticationPrincipal CurrentUser reviewer, @PathVariable Long id,
                                       @Valid @RequestBody ReviewRequests.Review request) {
        return service.review(reviewer, id, request);
    }
}
