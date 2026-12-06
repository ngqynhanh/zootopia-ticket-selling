package com.zoopass.order;

import com.zoopass.catalog.Combo;
import com.zoopass.catalog.TicketCategory;
import com.zoopass.catalog.TicketType;
import com.zoopass.common.exception.FieldValidationException;
import com.zoopass.order.pricing.PricingLine;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

/**
 * Booking rules that do not depend on the database, so they can be unit-tested with any date and time.
 * The values (30 days, 17:30, ...) come from {@code system_settings} and the catalog.
 */
public final class OrderRules {

    /** The zoo's time zone: "today" and the 17:30 cut-off are local times in Ho Chi Minh City. */
    public static final ZoneId ZOO_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    static final String INFANT_CODE = "GATE_INFANT";

    private OrderRules() {
    }

    /**
     * The visit must be between today and {@code maxDaysAhead} days from now; tickets for today are
     * sold only until {@code salesCutoff}.
     */
    public static void checkVisitDate(LocalDate visitDate, ZonedDateTime now, int maxDaysAhead, LocalTime salesCutoff) {
        LocalDate today = now.toLocalDate();
        if (visitDate.isBefore(today)) {
            throw new FieldValidationException("visitDate", "Ngày tham quan không được ở trong quá khứ");
        }
        if (visitDate.isAfter(today.plusDays(maxDaysAhead))) {
            throw new FieldValidationException("visitDate", "Chỉ đặt vé trước tối đa " + maxDaysAhead + " ngày");
        }
        if (visitDate.equals(today) && !now.toLocalTime().isBefore(salesCutoff)) {
            throw new FieldValidationException("visitDate",
                    "Đã quá " + salesCutoff + ", vé cho hôm nay đã ngưng bán. Vui lòng chọn ngày khác");
        }
    }

    /**
     * Quantity rules of each product, plus: children under 1 m must come with an adult ticket, and the
     * order must admit at least one person at the gate.
     */
    public static void checkLines(List<PricingLine> lines) {
        for (PricingLine line : lines) {
            if (line.ticketType() != null) {
                TicketType type = line.ticketType();
                if (line.quantity() < type.getMinQuantity()) {
                    throw new FieldValidationException("items",
                            type.getName() + ": tối thiểu " + type.getMinQuantity() + " vé");
                }
            } else {
                Combo combo = line.combo();
                if (line.quantity() < combo.getMinParticipants()) {
                    throw new FieldValidationException("items",
                            combo.getName() + ": tối thiểu " + combo.getMinParticipants() + " người");
                }
                if (combo.getMaxParticipants() != null && line.quantity() > combo.getMaxParticipants()) {
                    throw new FieldValidationException("items",
                            combo.getName() + ": tối đa " + combo.getMaxParticipants() + " người");
                }
            }
        }

        boolean hasInfant = lines.stream()
                .anyMatch(line -> line.ticketType() != null && INFANT_CODE.equals(line.ticketType().getCode()));
        if (hasInfant && lines.stream().noneMatch(OrderRules::isAdultEntry)) {
            throw new FieldValidationException("items", "Trẻ em dưới 1 m phải đi cùng ít nhất 1 vé người lớn");
        }

        boolean admitsSomeone = lines.stream().anyMatch(line -> line.combo() != null
                || line.isCategory(TicketCategory.GATE) || line.isCategory(TicketCategory.PASS));
        if (!admitsSomeone) {
            throw new FieldValidationException("items", "Đơn cần ít nhất 1 vé vào cổng hoặc 1 combo");
        }
    }

    /** A gate ticket or pass with no upper height limit, i.e. for adults (GATE_ADULT, adult passes). */
    private static boolean isAdultEntry(PricingLine line) {
        TicketType type = line.ticketType();
        return type != null
                && (type.getCategory() == TicketCategory.GATE || type.getCategory() == TicketCategory.PASS)
                && !INFANT_CODE.equals(type.getCode())
                && type.getMaxHeightCm() == null;
    }
}
