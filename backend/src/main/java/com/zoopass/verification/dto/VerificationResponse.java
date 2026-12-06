package com.zoopass.verification.dto;

import com.zoopass.verification.DocumentType;
import com.zoopass.verification.Verification;
import com.zoopass.verification.VerificationStatus;
import java.time.Instant;

/**
 * An uploaded document as returned by the API. {@code fileUrl} points to the protected download
 * endpoint, never to the storage location.
 */
public record VerificationResponse(
        Long id,
        Long groupBookingId,
        Long orderId,
        Long uploadedBy,
        DocumentType documentType,
        String originalFileName,
        String mimeType,
        int fileSizeBytes,
        VerificationStatus status,
        Long reviewerId,
        String reviewerNote,
        Instant reviewedAt,
        Instant createdAt,
        String fileUrl) {

    public static VerificationResponse from(Verification v) {
        return new VerificationResponse(v.getId(), v.getGroupBookingId(), v.getOrderId(), v.getUploadedBy(),
                v.getDocumentType(), v.getOriginalFileName(), v.getMimeType(), v.getFileSizeBytes(), v.getStatus(),
                v.getReviewerId(), v.getReviewerNote(), v.getReviewedAt(), v.getCreatedAt(),
                "/api/v1/verifications/" + v.getId() + "/file");
    }
}
