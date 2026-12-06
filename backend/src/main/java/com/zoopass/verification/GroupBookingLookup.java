package com.zoopass.verification;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Read-only view of a group booking for the verification module: who owns it and what state its order
 * is in. Plain SQL instead of JPA entities, so this module does not depend on the orders module.
 */
@Component
public class GroupBookingLookup {

    /**
     * @param groupBookingId   the booking
     * @param orderId          its order
     * @param ownerId          user who placed the order
     * @param orderStatus      order status, e.g. SUBMITTED or PENDING_VERIFICATION
     * @param organizationName name shown in the staff review queue
     */
    public record BookingInfo(Long groupBookingId, Long orderId, Long ownerId, String orderStatus,
                              String organizationName) {
    }

    private final JdbcTemplate jdbc;
    private final NamedParameterJdbcTemplate namedJdbc;

    public GroupBookingLookup(JdbcTemplate jdbc, NamedParameterJdbcTemplate namedJdbc) {
        this.jdbc = jdbc;
        this.namedJdbc = namedJdbc;
    }

    /** Organization names of several bookings in one query (for a page of the review queue). */
    public Map<Long, String> organizationNames(Collection<Long> groupBookingIds) {
        if (groupBookingIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, String> names = new HashMap<>();
        namedJdbc.query("SELECT id, organization_name FROM group_bookings WHERE id IN (:ids)",
                Map.of("ids", groupBookingIds),
                rs -> {
                    names.put(rs.getLong(1), rs.getString(2));
                });
        return names;
    }

    public Optional<BookingInfo> find(Long groupBookingId) {
        return query(groupBookingId, "");
    }

    /**
     * Same as {@link #find} but locks the group booking row until the transaction ends. Uploads and reviews
     * of one booking then run one at a time, and so does the orders module, which locks the same row before
     * changing the order's status.
     */
    public Optional<BookingInfo> findForUpdate(Long groupBookingId) {
        return query(groupBookingId, " FOR UPDATE OF gb");
    }

    private Optional<BookingInfo> query(Long groupBookingId, String lock) {
        List<BookingInfo> rows = jdbc.query("""
                SELECT gb.id, gb.order_id, o.user_id, o.status, gb.organization_name
                FROM group_bookings gb
                JOIN orders o ON o.id = gb.order_id
                WHERE gb.id = ?
                """ + lock,
                (rs, row) -> new BookingInfo(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getString(4),
                        rs.getString(5)),
                groupBookingId);
        return rows.stream().findFirst();
    }
}
