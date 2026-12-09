package com.zoopass.checkin.dto;

import com.zoopass.checkin.Gate;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Request bodies of the gate check-in endpoints. */
public final class CheckInRequests {

    private CheckInRequests() {
    }

    /**
     * Reads a QR without using it.
     *
     * @param code what the scanner read: {@code ZOOPASS:<token>} or the bare token
     */
    public record LookupRequest(
            @NotBlank(message = "Vui lòng quét mã QR") @Size(max = 100, message = "Mã QR không hợp lệ")
            String code) {
    }

    /**
     * Admits {@code people} visitors with one scan.
     *
     * @param code   what the scanner read: {@code ZOOPASS:<token>} or the bare token
     * @param people visitors entering with this scan (the setting {@code ticket.max_people_per_scan} caps it)
     * @param gate   gate where the scan happens
     */
    public record ScanRequest(
            @NotBlank(message = "Vui lòng quét mã QR") @Size(max = 100, message = "Mã QR không hợp lệ")
            String code,

            @NotNull(message = "Vui lòng nhập số người vào")
            @Min(value = 1, message = "Ít nhất 1 người") @Max(value = 4, message = "Tối đa 4 người mỗi lần quét")
            Integer people,

            @NotNull(message = "Vui lòng chọn cổng")
            Gate gate) {
    }
}
