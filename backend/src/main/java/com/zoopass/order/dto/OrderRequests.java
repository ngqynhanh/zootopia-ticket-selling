package com.zoopass.order.dto;

import com.zoopass.common.validation.PlainText;
import com.zoopass.common.validation.ValidationPatterns;
import com.zoopass.order.OrderStatus;
import com.zoopass.order.OrderType;
import com.zoopass.order.VisitorGroup;
import com.zoopass.order.group.GroupCategory;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;

/** Request bodies and query parameters of the order endpoints. Prices are never part of a request. */
public final class OrderRequests {

    private OrderRequests() {
    }

    /** One line of an individual order: a ticket type or a combo (exactly one of the two ids). */
    public record Line(
            Long ticketTypeId,
            Long comboId,
            @Min(value = 1, message = "Số lượng tối thiểu là 1")
            @Max(value = 500, message = "Số lượng tối đa là 500")
            int quantity) {
    }

    public record CreateOrder(
            @NotNull(message = "Vui lòng chọn ngày tham quan")
            LocalDate visitDate,
            @NotEmpty(message = "Vui lòng chọn ít nhất 1 loại vé")
            @Size(max = 20, message = "Tối đa 20 dòng vé")
            List<@Valid @NotNull Line> items,
            /** Where the e-ticket is sent; defaults to the account's email. */
            @Email(message = "Email không đúng định dạng")
            @Size(max = 255, message = "Email tối đa 255 ký tự")
            String contactEmail,
            @Pattern(regexp = ValidationPatterns.PHONE, message = ValidationPatterns.PHONE_MESSAGE)
            String contactPhone,
            @Size(max = 500, message = "Ghi chú tối đa 500 ký tự")
            @PlainText
            String note,
            @AssertTrue(message = "Vui lòng đồng ý với chính sách mua vé")
            boolean policyAccepted) {
    }

    /** One line of a group booking: a ticket type and who the tickets are for. */
    public record GroupLine(
            @NotNull(message = "Vui lòng chọn loại vé")
            Long ticketTypeId,
            @NotNull(message = "Vui lòng chọn đối tượng")
            VisitorGroup visitorGroup,
            @Min(value = 1, message = "Số lượng tối thiểu là 1")
            @Max(value = 1000, message = "Số lượng tối đa là 1000")
            int quantity) {
    }

    public record CreateGroupBooking(
            @NotNull(message = "Vui lòng chọn ngày tham quan")
            LocalDate visitDate,
            @NotNull(message = "Vui lòng chọn loại đoàn")
            GroupCategory category,
            @NotBlank(message = "Vui lòng nhập tên đơn vị")
            @Size(max = 200, message = "Tên đơn vị tối đa 200 ký tự")
            @PlainText
            String organizationName,
            @Size(max = 300, message = "Địa chỉ tối đa 300 ký tự")
            @PlainText
            String organizationAddress,
            @NotBlank(message = "Vui lòng nhập người liên hệ")
            @Size(max = 120, message = "Tên người liên hệ tối đa 120 ký tự")
            @PlainText
            String contactName,
            @NotBlank(message = "Vui lòng nhập số điện thoại liên hệ")
            @Pattern(regexp = ValidationPatterns.PHONE, message = ValidationPatterns.PHONE_MESSAGE)
            String contactPhone,
            @Email(message = "Email không đúng định dạng")
            @Size(max = 255, message = "Email tối đa 255 ký tự")
            String contactEmail,
            /** VI or EN to book guides (one per 50 visitors); null for no guide. */
            @Pattern(regexp = "VI|EN", message = "Ngôn ngữ thuyết minh phải là VI hoặc EN")
            String guideLanguage,
            @Size(max = 500, message = "Ghi chú tối đa 500 ký tự")
            @PlainText
            String note,
            @NotEmpty(message = "Vui lòng chọn ít nhất 1 loại vé")
            @Size(max = 20, message = "Tối đa 20 dòng vé")
            List<@Valid @NotNull GroupLine> items,
            @AssertTrue(message = "Vui lòng đồng ý với chính sách đặt vé đoàn")
            boolean policyAccepted) {
    }

    public record Cancel(
            @Size(max = 300, message = "Lý do tối đa 300 ký tự")
            @PlainText
            String reason) {
    }

    /** Staff order list filters (all optional). {@code q} matches the order code or contact email. */
    public record Search(String q, OrderStatus status, OrderType type, LocalDate visitFrom, LocalDate visitTo) {
    }
}
