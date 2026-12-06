package com.zoopass.verification;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.common.exception.ApiException;
import com.zoopass.common.exception.BusinessRuleException;
import com.zoopass.common.exception.ErrorCode;
import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.security.CurrentUser;
import com.zoopass.storage.FileStorage;
import com.zoopass.storage.UploadValidator;
import com.zoopass.user.Role;
import com.zoopass.verification.GroupBookingLookup.BookingInfo;
import com.zoopass.verification.dto.VerificationResponse;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/**
 * Proof documents of group bookings: upload, listing, protected download and deletion.
 *
 * <p>Access rules: the customer who owns the booking may upload, view and delete (while pending);
 * staff, managers and admins may view every document.
 */
@Service
public class VerificationService {

    static final String ENTITY = "VERIFICATION";
    private static final String FOLDER = "verifications";
    /** Documents can be added until the booking has been decided (or again after a rejection). */
    private static final Set<String> UPLOAD_ALLOWED_ORDER_STATUSES =
            Set.of("DRAFT", "SUBMITTED", "PENDING_VERIFICATION", "REJECTED");
    static final int MAX_DOCUMENTS_PER_BOOKING = 10;

    private final VerificationRepository repository;
    private final GroupBookingLookup bookings;
    private final UploadValidator validator;
    private final FileStorage storage;
    private final AuditLogService auditLog;

    public VerificationService(VerificationRepository repository, GroupBookingLookup bookings,
                               UploadValidator validator, FileStorage storage, AuditLogService auditLog) {
        this.repository = repository;
        this.bookings = bookings;
        this.validator = validator;
        this.storage = storage;
        this.auditLog = auditLog;
    }

    /** A downloadable file with the metadata needed for the HTTP response. */
    public record FileDownload(Resource resource, String mimeType, String fileName) {
    }

    @Transactional
    public VerificationResponse upload(CurrentUser user, Long groupBookingId, DocumentType type, MultipartFile file) {
        // Locked until commit: two uploads at once could otherwise both pass the 10-document limit below.
        BookingInfo booking = bookings.findForUpdate(groupBookingId)
                .orElseThrow(() -> new ResourceNotFoundException("đơn đoàn", groupBookingId));
        if (!booking.ownerId().equals(user.id())) {
            throw forbidden();
        }
        if (!UPLOAD_ALLOWED_ORDER_STATUSES.contains(booking.orderStatus())) {
            throw new BusinessRuleException("Không thể thêm minh chứng khi đơn đã được xử lý");
        }
        if (repository.countByGroupBookingIdAndStatusNot(groupBookingId, VerificationStatus.REJECTED)
                >= MAX_DOCUMENTS_PER_BOOKING) {
            throw new BusinessRuleException("Mỗi đơn đoàn có tối đa " + MAX_DOCUMENTS_PER_BOOKING + " minh chứng");
        }
        UploadValidator.ValidatedFile checked = validator.validate(file);

        String key = storeFile(file, checked);
        try {
            Verification saved = repository.saveAndFlush(new Verification(user.id(), groupBookingId,
                    booking.orderId(), type, key, checked.safeOriginalName(), checked.type().mimeType(),
                    (int) checked.size()));
            Map<String, Object> audit = Map.of("groupBookingId", groupBookingId, "documentType", type,
                    "fileName", checked.safeOriginalName());
            // The audit log commits on its own: only record the upload once it is really saved.
            AfterTransaction.onCommit(() ->
                    auditLog.record(AuditAction.DOCUMENT_UPLOADED, ENTITY, saved.getId(), null, audit));
            return VerificationResponse.from(saved);
        } catch (RuntimeException ex) {
            // The database row was not created: do not leave an orphan file behind.
            storage.delete(key);
            throw ex;
        }
    }

    @Transactional(readOnly = true)
    public List<VerificationResponse> listForBooking(CurrentUser user, Long groupBookingId) {
        BookingInfo booking = findBooking(groupBookingId);
        checkCanView(user, booking.ownerId());
        return repository.findByGroupBookingIdOrderByCreatedAtAsc(groupBookingId).stream()
                .map(VerificationResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public VerificationResponse get(CurrentUser user, Long id) {
        Verification verification = find(id);
        checkCanView(user, verification.getUploadedBy());
        return VerificationResponse.from(verification);
    }

    @Transactional(readOnly = true)
    public FileDownload download(CurrentUser user, Long id) {
        Verification verification = find(id);
        checkCanView(user, verification.getUploadedBy());
        return new FileDownload(storage.load(verification.getStorageKey()), verification.getMimeType(),
                verification.getOriginalFileName());
    }

    /** The uploader may remove a document that has not been reviewed yet. */
    @Transactional
    public void delete(CurrentUser user, Long id) {
        Verification verification = find(id);
        if (!verification.getUploadedBy().equals(user.id())) {
            throw forbidden();
        }
        if (!verification.isPending()) {
            throw new BusinessRuleException("Không thể xoá minh chứng đã được duyệt hoặc từ chối");
        }
        repository.delete(verification);
        // Remove the file only once the row is really gone, so a rollback never leaves a row without its file.
        String key = verification.getStorageKey();
        AfterTransaction.onCommit(() -> storage.delete(key));
        Map<String, Object> audit = Map.of("groupBookingId", verification.getGroupBookingId(),
                "fileName", verification.getOriginalFileName());
        AfterTransaction.onCommit(() -> auditLog.record(AuditAction.DOCUMENT_DELETED, ENTITY, id, audit, null));
    }

    Verification find(Long id) {
        return repository.findById(id).orElseThrow(() -> new ResourceNotFoundException("minh chứng", id));
    }

    private BookingInfo findBooking(Long groupBookingId) {
        return bookings.find(groupBookingId)
                .orElseThrow(() -> new ResourceNotFoundException("đơn đoàn", groupBookingId));
    }

    private static void checkCanView(CurrentUser user, Long ownerId) {
        if (!ownerId.equals(user.id()) && !isStaff(user)) {
            throw forbidden();
        }
    }

    static boolean isStaff(CurrentUser user) {
        return user.hasAnyRole(Role.STAFF, Role.MANAGER, Role.ADMIN);
    }

    private String storeFile(MultipartFile file, UploadValidator.ValidatedFile checked) {
        try (InputStream in = file.getInputStream()) {
            return storage.store(FOLDER, checked.type().extension(), in);
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    private static ApiException forbidden() {
        return new ApiException(ErrorCode.FORBIDDEN, "Bạn không có quyền truy cập minh chứng của đơn này");
    }
}
