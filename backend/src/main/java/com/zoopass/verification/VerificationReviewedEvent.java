package com.zoopass.verification;

/**
 * Published after staff approve or reject a proof document, inside the same transaction.
 *
 * <p>This is the hand-over point to the group-booking module (week 3, tasks 2–3): it listens with
 * {@code @EventListener}, decides the booking's {@code verification_status} (for example "approved when
 * every document is approved") and moves the order from {@code PENDING_VERIFICATION} to
 * {@code APPROVED} or {@code REJECTED}. This module never changes orders itself (Observer pattern).
 *
 * @param verificationId the reviewed document
 * @param groupBookingId its group booking
 * @param orderId        the booking's order
 * @param approved       staff decision
 * @param note           reason given by staff (required when rejected)
 * @param reviewerId     staff user who decided
 */
public record VerificationReviewedEvent(Long verificationId, Long groupBookingId, Long orderId, boolean approved,
                                        String note, Long reviewerId) {
}
