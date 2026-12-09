package com.zoopass.verification;

import com.zoopass.order.group.GroupBookingService;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Turns document reviews into the group booking's outcome (the hand-over of {@link VerificationReviewedEvent}):
 * one rejected document rejects the booking and its order; the booking is approved once no document is still
 * waiting for review. Runs in the review's transaction, so the document decision and the order transition commit
 * together. {@code applyVerificationResult} ignores orders that are no longer PENDING_VERIFICATION.
 */
@Component
class GroupVerificationListener {

    private final VerificationRepository verifications;
    private final GroupBookingService groupBookings;

    GroupVerificationListener(VerificationRepository verifications, GroupBookingService groupBookings) {
        this.verifications = verifications;
        this.groupBookings = groupBookings;
    }

    @EventListener
    void onReviewed(VerificationReviewedEvent event) {
        if (event.groupBookingId() == null) {
            return;
        }
        if (!event.approved()) {
            groupBookings.applyVerificationResult(event.groupBookingId(), false, event.note(), event.reviewerId());
            return;
        }
        boolean nonePending = verifications.findByGroupBookingIdOrderByCreatedAtAsc(event.groupBookingId()).stream()
                .noneMatch(v -> v.getStatus() == VerificationStatus.PENDING);
        if (nonePending) {
            groupBookings.applyVerificationResult(event.groupBookingId(), true, null, event.reviewerId());
        }
    }
}
