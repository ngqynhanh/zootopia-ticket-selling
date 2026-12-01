package com.zoopass.verification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * An uploaded proof document and its review.
 *
 * <p>The group booking and order are referenced by id only, not as JPA relations: those entities are
 * owned by the orders module, and keeping this module independent lets both be developed in parallel.
 * The database still enforces the foreign keys.
 */
@Entity
@Table(name = "verifications")
public class Verification {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "uploaded_by", nullable = false)
    private Long uploadedBy;

    @Column(name = "group_booking_id")
    private Long groupBookingId;

    @Column(name = "order_id")
    private Long orderId;

    @Enumerated(EnumType.STRING)
    @Column(name = "document_type", nullable = false, length = 30)
    private DocumentType documentType;

    /** Storage key (not a public URL): the file is only served by an endpoint that checks permissions. */
    @Column(name = "file_url", nullable = false, length = 500)
    private String storageKey;

    @Column(name = "original_file_name", nullable = false)
    private String originalFileName;

    @Column(name = "mime_type", nullable = false, length = 50)
    private String mimeType;

    @Column(name = "file_size_bytes", nullable = false)
    private int fileSizeBytes;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private VerificationStatus status = VerificationStatus.PENDING;

    @Column(name = "reviewer_id")
    private Long reviewerId;

    @Column(name = "reviewer_note", length = 500)
    private String reviewerNote;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Verification() {
        // for JPA
    }

    public Verification(Long uploadedBy, Long groupBookingId, Long orderId, DocumentType documentType,
                        String storageKey, String originalFileName, String mimeType, int fileSizeBytes) {
        this.uploadedBy = uploadedBy;
        this.groupBookingId = groupBookingId;
        this.orderId = orderId;
        this.documentType = documentType;
        this.storageKey = storageKey;
        this.originalFileName = originalFileName;
        this.mimeType = mimeType;
        this.fileSizeBytes = fileSizeBytes;
    }

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
        updatedAt = createdAt;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    /** Records the staff decision. Only a pending document can be reviewed. */
    public void review(boolean approved, String note, Long reviewerId, Instant now) {
        this.status = approved ? VerificationStatus.APPROVED : VerificationStatus.REJECTED;
        this.reviewerNote = note;
        this.reviewerId = reviewerId;
        this.reviewedAt = now;
    }

    public boolean isPending() {
        return status == VerificationStatus.PENDING;
    }

    public Long getId() {
        return id;
    }

    public Long getUploadedBy() {
        return uploadedBy;
    }

    public Long getGroupBookingId() {
        return groupBookingId;
    }

    public Long getOrderId() {
        return orderId;
    }

    public DocumentType getDocumentType() {
        return documentType;
    }

    public String getStorageKey() {
        return storageKey;
    }

    public String getOriginalFileName() {
        return originalFileName;
    }

    public String getMimeType() {
        return mimeType;
    }

    public int getFileSizeBytes() {
        return fileSizeBytes;
    }

    public VerificationStatus getStatus() {
        return status;
    }

    public Long getReviewerId() {
        return reviewerId;
    }

    public String getReviewerNote() {
        return reviewerNote;
    }

    public Instant getReviewedAt() {
        return reviewedAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
