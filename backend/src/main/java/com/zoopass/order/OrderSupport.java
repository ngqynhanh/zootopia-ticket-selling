package com.zoopass.order;

import com.zoopass.catalog.Combo;
import com.zoopass.catalog.ComboRepository;
import com.zoopass.catalog.TicketType;
import com.zoopass.catalog.TicketTypeRepository;
import com.zoopass.common.exception.ApiException;
import com.zoopass.common.exception.ErrorCode;
import com.zoopass.common.exception.FieldValidationException;
import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.order.dto.OrderResponse;
import com.zoopass.order.group.GroupBooking;
import com.zoopass.order.group.GroupBookingRepository;
import com.zoopass.security.CurrentUser;
import com.zoopass.setting.SystemSettingService;
import com.zoopass.user.Role;
import com.zoopass.user.UserRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/** Helpers shared by individual orders and group bookings: catalog lookups, rules, codes, access. */
@Component
public class OrderSupport {

    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final DateTimeFormatter CODE_DATE = DateTimeFormatter.ofPattern("yyMMdd");
    private static final SecureRandom RANDOM = new SecureRandom();

    private final OrderRepository orders;
    private final GroupBookingRepository groupBookings;
    private final TicketTypeRepository ticketTypes;
    private final ComboRepository combos;
    private final UserRepository users;
    private final SystemSettingService settings;
    private final Clock clock;

    public OrderSupport(OrderRepository orders, GroupBookingRepository groupBookings, TicketTypeRepository ticketTypes,
                        ComboRepository combos, UserRepository users, SystemSettingService settings, Clock clock) {
        this.orders = orders;
        this.groupBookings = groupBookings;
        this.ticketTypes = ticketTypes;
        this.combos = combos;
        this.users = users;
        this.settings = settings;
        this.clock = clock;
    }

    public ZonedDateTime zooNow() {
        return ZonedDateTime.now(clock.withZone(OrderRules.ZOO_ZONE));
    }

    public void checkVisitDate(LocalDate visitDate) {
        OrderRules.checkVisitDate(visitDate, zooNow(), settings.getInt("booking.max_days_ahead"),
                settings.getTime("ticket.sales_cutoff_time"));
    }

    public TicketType activeTicketType(Long id) {
        return ticketTypes.findById(id)
                .filter(TicketType::isActive)
                .orElseThrow(() -> new FieldValidationException("items", "Loại vé #" + id + " không tồn tại hoặc đã ngừng bán"));
    }

    public Combo activeCombo(Long id) {
        return combos.findById(id)
                .filter(Combo::isActive)
                .orElseThrow(() -> new FieldValidationException("items", "Combo #" + id + " không tồn tại hoặc đã ngừng bán"));
    }

    /** E.g. ZP261205K7QM2D: date of the order plus 6 random characters. */
    public String newOrderCode() {
        String prefix = "ZP" + zooNow().format(CODE_DATE);
        String code;
        do {
            StringBuilder builder = new StringBuilder(prefix);
            for (int i = 0; i < 6; i++) {
                builder.append(CODE_ALPHABET.charAt(RANDOM.nextInt(CODE_ALPHABET.length())));
            }
            code = builder.toString();
        } while (orders.existsByOrderCode(code));
        return code;
    }

    /** The requested contact email, or the account's email when none was given. */
    public String contactEmail(CurrentUser user, String requested) {
        if (StringUtils.hasText(requested)) {
            return requested.trim();
        }
        return users.findById(user.id()).orElseThrow().getEmail();
    }

    public static boolean isStaff(CurrentUser user) {
        return user.hasAnyRole(Role.STAFF, Role.MANAGER, Role.ADMIN);
    }

    /** Locks and returns an order the user owns (staff may act on any order when {@code staffAllowed}). */
    public Order lockForUser(Long orderId, CurrentUser user, boolean staffAllowed) {
        Order order = orders.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("đơn hàng", orderId));
        checkAccess(order, user, staffAllowed);
        return order;
    }

    public void checkAccess(Order order, CurrentUser user, boolean staffAllowed) {
        if (order.getUserId().equals(user.id()) || (staffAllowed && isStaff(user))) {
            return;
        }
        throw new ApiException(ErrorCode.FORBIDDEN, "Bạn không có quyền với đơn hàng này");
    }

    public GroupBooking bookingOf(Order order) {
        return order.getOrderType() == OrderType.GROUP
                ? groupBookings.findByOrderId(order.getId()).orElseThrow()
                : null;
    }

    public OrderResponse toResponse(Order order) {
        return OrderResponse.from(order, bookingOf(order));
    }
}
