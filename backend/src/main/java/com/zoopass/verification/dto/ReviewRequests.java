package com.zoopass.verification.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.zoopass.common.validation.PlainText;
import com.zoopass.verification.DocumentType;
import com.zoopass.verification.VerificationStatus;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;

/** Request body and filters of the staff review endpoints. */
public final class ReviewRequests {

    private ReviewRequests() {
    }

    /**
     * Staff decision on one document.
     *
     * @param approved true to approve, false to reject
     * @param note     reason shown to the customer; required when rejecting
     */
    public record Review(
            @NotNull(message = "Vui lòng chọn duyệt hoặc từ chối") Boolean approved,
            @Size(max = 500, message = "Ghi chú tối đa 500 ký tự") @PlainText String note) {

        /** Cross-field rule, reported as field "noteForRejection". */
        @JsonIgnore
        @AssertTrue(message = "Vui lòng nhập lý do từ chối")
        public boolean isNoteForRejection() {
            return !Boolean.FALSE.equals(approved) || (note != null && !note.isBlank());
        }
    }

    /**
     * Review-queue filters (all optional).
     *
     * @param status         defaults to PENDING when omitted
     * @param groupBookingId documents of one booking
     * @param uploadedBy     documents of one customer
     * @param from           uploaded at or after
     * @param to             uploaded before
     */
    public record QueueSearch(VerificationStatus status, DocumentType documentType, Long groupBookingId,
                              Long uploadedBy, Instant from, Instant to) {
    }
}
