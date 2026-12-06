package com.zoopass.verification;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.exception.BusinessRuleException;
import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.security.CurrentUser;
import com.zoopass.verification.dto.QueueItem;
import com.zoopass.verification.dto.ReviewRequests;
import com.zoopass.verification.dto.VerificationResponse;
import jakarta.persistence.criteria.Predicate;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Staff side of proof documents: the review queue and the approve / reject decision.
 * Access is restricted to STAFF, MANAGER and ADMIN in the controller.
 */
@Service
public class VerificationReviewService {

    /** Order status in which the booking's documents are reviewed (see the orders module's state machine). */
    static final String REVIEWABLE_ORDER_STATUS = "PENDING_VERIFICATION";

    private final VerificationRepository repository;
    private final GroupBookingLookup bookings;
    private final ApplicationEventPublisher events;
    private final AuditLogService auditLog;
    private final Clock clock;

    public VerificationReviewService(VerificationRepository repository, GroupBookingLookup bookings,
                                     ApplicationEventPublisher events, AuditLogService auditLog, Clock clock) {
        this.repository = repository;
        this.bookings = bookings;
        this.events = events;
        this.auditLog = auditLog;
        this.clock = clock;
    }

    /** The queue shows pending documents unless another status is asked for. */
    @Transactional(readOnly = true)
    public PageResponse<QueueItem> queue(ReviewRequests.QueueSearch search, Pageable pageable) {
        Page<Verification> page = repository.findAll(matching(search), pageable);
        Map<Long, String> organizations = bookings.organizationNames(page.getContent().stream()
                .map(Verification::getGroupBookingId).filter(Objects::nonNull).distinct().toList());
        return PageResponse.of(page, v -> new QueueItem(VerificationResponse.from(v),
                organizations.get(v.getGroupBookingId())));
    }

    /**
     * Approves or rejects one document and publishes {@link VerificationReviewedEvent}.
     * Only documents of a booking whose order is waiting for verification can be decided: once the order
     * has been approved, cancelled or paid, a late decision must not reach the order state machine.
     * The booking and the document are locked while deciding, so two staff members cannot review at once.
     */
    @Transactional
    public VerificationResponse review(CurrentUser reviewer, Long id, ReviewRequests.Review request) {
        Long groupBookingId = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("minh chứng", id))
                .getGroupBookingId();
        if (groupBookingId != null) {
            // Lock the booking first, in the same order as uploads, so the two cannot deadlock.
            String orderStatus = bookings.findForUpdate(groupBookingId)
                    .orElseThrow(() -> new ResourceNotFoundException("đơn đoàn", groupBookingId))
                    .orderStatus();
            if (!REVIEWABLE_ORDER_STATUS.equals(orderStatus)) {
                throw new BusinessRuleException("Đơn đoàn này không còn chờ duyệt minh chứng");
            }
        }
        Verification verification = repository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("minh chứng", id));
        if (!verification.isPending()) {
            throw new BusinessRuleException("Minh chứng này đã được xử lý");
        }
        if (verification.getUploadedBy().equals(reviewer.id())) {
            throw new BusinessRuleException("Bạn không thể tự duyệt minh chứng của chính mình");
        }
        String note = request.note() == null || request.note().isBlank() ? null : request.note().trim();
        verification.review(request.approved(), note, reviewer.id(), clock.instant());

        Map<String, Object> newValue = note == null ? Map.of("status", verification.getStatus())
                : Map.of("status", verification.getStatus(), "note", note);
        // Recorded after commit: if the order module's listener fails, the decision is rolled back and must
        // not appear in the audit trail.
        AfterTransaction.onCommit(() -> auditLog.record(AuditAction.DOCUMENT_REVIEWED, VerificationService.ENTITY,
                id, Map.of("status", VerificationStatus.PENDING), newValue));
        events.publishEvent(new VerificationReviewedEvent(id, verification.getGroupBookingId(),
                verification.getOrderId(), request.approved(), note, reviewer.id()));
        return VerificationResponse.from(verification);
    }

    private static Specification<Verification> matching(ReviewRequests.QueueSearch search) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            VerificationStatus status = search.status() == null ? VerificationStatus.PENDING : search.status();
            predicates.add(cb.equal(root.get("status"), status));
            if (search.documentType() != null) {
                predicates.add(cb.equal(root.get("documentType"), search.documentType()));
            }
            if (search.groupBookingId() != null) {
                predicates.add(cb.equal(root.get("groupBookingId"), search.groupBookingId()));
            }
            if (search.uploadedBy() != null) {
                predicates.add(cb.equal(root.get("uploadedBy"), search.uploadedBy()));
            }
            if (search.from() != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), search.from()));
            }
            if (search.to() != null) {
                predicates.add(cb.lessThan(root.get("createdAt"), search.to()));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }
}
