package com.zoopass.order.group;

import com.zoopass.common.entity.BaseEntity;
import com.zoopass.order.Order;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;

/** Group details of a GROUP order (table {@code group_bookings}, one row per order). */
@Entity
@Table(name = "group_bookings")
public class GroupBooking extends BaseEntity {

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false, unique = true)
    private Order order;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "group_policy_id", nullable = false)
    private GroupPolicy policy;

    @Column(name = "organization_name", nullable = false, length = 200)
    private String organizationName;

    @Column(name = "organization_address", length = 300)
    private String organizationAddress;

    @Column(name = "contact_name", nullable = false, length = 120)
    private String contactName;

    @Column(name = "contact_phone", nullable = false, length = 20)
    private String contactPhone;

    @Column(name = "total_visitors", nullable = false)
    private int totalVisitors;

    @Column(name = "guide_count", nullable = false)
    private short guideCount;

    /** VI or EN; null when no guide was booked. */
    @Column(name = "guide_language", length = 5)
    private String guideLanguage;

    @Column(name = "uses_train", nullable = false)
    private boolean usesTrain;

    @Column(name = "deposit_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal depositAmount;

    @Enumerated(EnumType.STRING)
    @Column(name = "verification_status", nullable = false, length = 20)
    private VerificationStatus verificationStatus;

    @Column(name = "reviewed_by")
    private Long reviewedBy;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "reject_reason", length = 500)
    private String rejectReason;

    protected GroupBooking() {
        // for JPA
    }

    public GroupBooking(Order order, GroupPolicy policy, String organizationName, String organizationAddress,
                        String contactName, String contactPhone, int totalVisitors, int guideCount,
                        String guideLanguage, boolean usesTrain, BigDecimal depositAmount) {
        this.order = order;
        this.policy = policy;
        this.organizationName = organizationName;
        this.organizationAddress = organizationAddress;
        this.contactName = contactName;
        this.contactPhone = contactPhone;
        this.totalVisitors = totalVisitors;
        this.guideCount = (short) guideCount;
        this.guideLanguage = guideLanguage;
        this.usesTrain = usesTrain;
        this.depositAmount = depositAmount;
        this.verificationStatus = policy.isRequiresVerification()
                ? VerificationStatus.PENDING : VerificationStatus.NOT_REQUIRED;
    }

    /** Staff accepted or rejected the proof documents. */
    public void recordReview(boolean approved, Long reviewerId, String reason, Instant now) {
        this.verificationStatus = approved ? VerificationStatus.APPROVED : VerificationStatus.REJECTED;
        this.reviewedBy = reviewerId;
        this.reviewedAt = now;
        this.rejectReason = approved ? null : reason;
    }

    /** The customer uploaded new documents after a rejection: back to the review queue. */
    public void resubmit() {
        this.verificationStatus = VerificationStatus.PENDING;
        this.reviewedBy = null;
        this.reviewedAt = null;
        this.rejectReason = null;
    }

    public Order getOrder() {
        return order;
    }

    public GroupPolicy getPolicy() {
        return policy;
    }

    public String getOrganizationName() {
        return organizationName;
    }

    public String getOrganizationAddress() {
        return organizationAddress;
    }

    public String getContactName() {
        return contactName;
    }

    public String getContactPhone() {
        return contactPhone;
    }

    public int getTotalVisitors() {
        return totalVisitors;
    }

    public int getGuideCount() {
        return guideCount;
    }

    public String getGuideLanguage() {
        return guideLanguage;
    }

    public boolean isUsesTrain() {
        return usesTrain;
    }

    public BigDecimal getDepositAmount() {
        return depositAmount;
    }

    public VerificationStatus getVerificationStatus() {
        return verificationStatus;
    }

    public Instant getReviewedAt() {
        return reviewedAt;
    }

    public String getRejectReason() {
        return rejectReason;
    }
}
