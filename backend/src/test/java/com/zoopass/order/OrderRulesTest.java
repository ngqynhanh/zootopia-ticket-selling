package com.zoopass.order;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zoopass.catalog.Combo;
import com.zoopass.catalog.TicketCategory;
import com.zoopass.catalog.TicketType;
import com.zoopass.common.exception.FieldValidationException;
import com.zoopass.order.pricing.PricingLine;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Date and quantity rules, with fixed times (no database). */
class OrderRulesTest {

    private static final LocalTime CUTOFF = LocalTime.of(17, 30);
    private static final ZonedDateTime MORNING = ZonedDateTime.of(2026, 12, 5, 9, 0, 0, 0, OrderRules.ZOO_ZONE);
    private static final ZonedDateTime EVENING = MORNING.withHour(17).withMinute(30);
    private static final LocalDate TODAY = MORNING.toLocalDate();

    private final TicketType adult = gate("GATE_ADULT", null);
    private final TicketType child = gate("GATE_CHILD", (short) 130);
    private final TicketType infant = gate("GATE_INFANT", (short) 100);

    @Test
    void visitDateMustBeWithinTheBookingWindow() {
        assertThatCode(() -> OrderRules.checkVisitDate(TODAY, MORNING, 30, CUTOFF)).doesNotThrowAnyException();
        assertThatCode(() -> OrderRules.checkVisitDate(TODAY.plusDays(30), MORNING, 30, CUTOFF))
                .doesNotThrowAnyException();

        assertRejected(() -> OrderRules.checkVisitDate(TODAY.minusDays(1), MORNING, 30, CUTOFF), "visitDate");
        assertRejected(() -> OrderRules.checkVisitDate(TODAY.plusDays(31), MORNING, 30, CUTOFF), "visitDate");
    }

    @Test
    void todayIsSoldOnlyUntilTheCutoff() {
        assertRejected(() -> OrderRules.checkVisitDate(TODAY, EVENING, 30, CUTOFF), "visitDate");
        assertThatCode(() -> OrderRules.checkVisitDate(TODAY.plusDays(1), EVENING, 30, CUTOFF))
                .doesNotThrowAnyException();
    }

    @Test
    void infantsNeedAnAdultTicket() {
        assertRejected(() -> OrderRules.checkLines(List.of(line(infant, 1), line(child, 1))), "items");
        assertThatCode(() -> OrderRules.checkLines(List.of(line(infant, 1), line(adult, 1))))
                .doesNotThrowAnyException();
    }

    @Test
    void minimumQuantitiesAndAtLeastOneEntry() {
        TicketType tour = new TicketType("TOUR_PRIVATE", "Tour xe điện riêng", TicketCategory.TOUR, BigDecimal.TEN);
        tour.setMinQuantity((short) 6);
        assertRejected(() -> OrderRules.checkLines(List.of(line(adult, 1), line(tour, 5))), "items");
        assertThatCode(() -> OrderRules.checkLines(List.of(line(adult, 1), line(tour, 6)))).doesNotThrowAnyException();

        // A tour alone admits nobody at the gate
        assertRejected(() -> OrderRules.checkLines(List.of(line(tour, 6))), "items");

        Combo combo = new Combo("COMBO_09", "Khu rừng", BigDecimal.TEN, (short) 90);
        combo.setMinParticipants((short) 2);
        combo.setMaxParticipants((short) 30);
        assertRejected(() -> OrderRules.checkLines(List.of(PricingLine.combo(combo, 1))), "items");
        assertRejected(() -> OrderRules.checkLines(List.of(PricingLine.combo(combo, 31))), "items");
        assertThatCode(() -> OrderRules.checkLines(List.of(PricingLine.combo(combo, 2)))).doesNotThrowAnyException();
    }

    private static TicketType gate(String code, Short maxHeightCm) {
        TicketType type = new TicketType(code, code, TicketCategory.GATE, BigDecimal.TEN);
        type.setMaxHeightCm(maxHeightCm);
        return type;
    }

    private static PricingLine line(TicketType type, int quantity) {
        return PricingLine.ticket(type, VisitorGroup.GENERAL, quantity);
    }

    private static void assertRejected(Runnable check, String field) {
        assertThatThrownBy(check::run)
                .isInstanceOfSatisfying(FieldValidationException.class,
                        e -> org.assertj.core.api.Assertions.assertThat(e.getErrors().get(0).field()).isEqualTo(field));
    }
}
