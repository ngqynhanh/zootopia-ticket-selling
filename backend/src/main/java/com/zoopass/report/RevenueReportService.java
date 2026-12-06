package com.zoopass.report;

import com.zoopass.common.exception.FieldValidationException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Revenue reports for managers, computed in SQL.
 *
 * <ul>
 *   <li>Revenue = money actually received: SUCCESS payments, by the Vietnam date they were paid.</li>
 *   <li>Sales by product = items of fully paid orders (PAID, COMPLETED), by visit date.</li>
 * </ul>
 * Date ranges are inclusive and at most 366 days; the default is the last 30 days.
 */
@Service
public class RevenueReportService {

    static final String ZONE = "Asia/Ho_Chi_Minh";
    private static final int MAX_DAYS = 366;

    public enum Granularity { DAY, MONTH }

    /** One point of the revenue series (days or months with no payment are included with zeros). */
    public record RevenuePoint(LocalDate period, long orders, long payments, BigDecimal revenue) {
    }

    /** Revenue split by a category (order type or payment purpose). */
    public record Share(String key, long payments, BigDecimal revenue) {
    }

    public record RevenueSummary(LocalDate from, LocalDate to, BigDecimal totalRevenue, long payments, long orders,
                                 BigDecimal averagePerOrder, List<Share> byOrderType, List<Share> byPurpose) {
    }

    /** Units sold and sales of one ticket type or combo. */
    public record ProductSales(String kind, String code, String name, long quantity, BigDecimal sales) {
    }

    /** A validated, inclusive date range. */
    public record Range(LocalDate from, LocalDate to) {
    }

    private final JdbcTemplate jdbc;
    private final Clock clock;

    public RevenueReportService(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public Range range(LocalDate from, LocalDate to) {
        LocalDate end = to != null ? to : LocalDate.now(clock.withZone(ZoneId.of(ZONE)));
        LocalDate start = from != null ? from : end.minusDays(29);
        if (start.isAfter(end)) {
            throw new FieldValidationException("from", "Ngày bắt đầu phải trước ngày kết thúc");
        }
        if (ChronoUnit.DAYS.between(start, end) >= MAX_DAYS) {
            throw new FieldValidationException("from", "Khoảng thời gian tối đa " + MAX_DAYS + " ngày");
        }
        return new Range(start, end);
    }

    @Transactional(readOnly = true)
    public List<RevenuePoint> series(Range range, Granularity granularity) {
        String unit = granularity == Granularity.MONTH ? "month" : "day";
        return jdbc.query("""
                        WITH periods AS (
                            SELECT generate_series(date_trunc('%1$s', ?::date), date_trunc('%1$s', ?::date),
                                                   interval '1 %1$s')::date AS period
                        ), paid AS (
                            SELECT date_trunc('%1$s', (p.paid_at AT TIME ZONE '%2$s'))::date AS period,
                                   p.order_id, p.amount
                            FROM payments p
                            WHERE p.status = 'SUCCESS'
                              AND (p.paid_at AT TIME ZONE '%2$s')::date BETWEEN ? AND ?
                        )
                        SELECT pe.period, count(DISTINCT pa.order_id), count(pa.order_id),
                               COALESCE(sum(pa.amount), 0)
                        FROM periods pe
                        LEFT JOIN paid pa ON pa.period = pe.period
                        GROUP BY pe.period
                        ORDER BY pe.period
                        """.formatted(unit, ZONE),
                (rs, row) -> new RevenuePoint(rs.getObject(1, LocalDate.class), rs.getLong(2), rs.getLong(3),
                        rs.getBigDecimal(4)),
                range.from(), range.to(), range.from(), range.to());
    }

    @Transactional(readOnly = true)
    public RevenueSummary summary(Range range) {
        String paidInRange = """
                FROM payments p JOIN orders o ON o.id = p.order_id
                WHERE p.status = 'SUCCESS' AND (p.paid_at AT TIME ZONE '%s')::date BETWEEN ? AND ?
                """.formatted(ZONE);
        var totals = jdbc.queryForMap("SELECT COALESCE(sum(p.amount), 0) AS revenue, count(*) AS payments, "
                + "count(DISTINCT p.order_id) AS orders " + paidInRange, range.from(), range.to());
        BigDecimal revenue = (BigDecimal) totals.get("revenue");
        long payments = ((Number) totals.get("payments")).longValue();
        long orders = ((Number) totals.get("orders")).longValue();
        BigDecimal average = orders == 0 ? BigDecimal.ZERO
                : revenue.divide(BigDecimal.valueOf(orders), 0, RoundingMode.HALF_UP);
        return new RevenueSummary(range.from(), range.to(), revenue, payments, orders, average,
                shares("o.order_type", paidInRange, range), shares("p.purpose", paidInRange, range));
    }

    @Transactional(readOnly = true)
    public List<ProductSales> byProduct(Range range) {
        return jdbc.query("""
                        SELECT CASE WHEN oi.combo_id IS NULL THEN 'TICKET' ELSE 'COMBO' END,
                               COALESCE(tt.code, c.code), COALESCE(tt.name, c.name),
                               sum(oi.quantity), sum(oi.line_total)
                        FROM order_items oi
                        JOIN orders o ON o.id = oi.order_id
                        LEFT JOIN ticket_types tt ON tt.id = oi.ticket_type_id
                        LEFT JOIN combos c ON c.id = oi.combo_id
                        WHERE o.status IN ('PAID', 'COMPLETED') AND o.visit_date BETWEEN ? AND ?
                        GROUP BY 1, 2, 3
                        ORDER BY sum(oi.line_total) DESC, 2
                        """,
                (rs, row) -> new ProductSales(rs.getString(1), rs.getString(2), rs.getString(3), rs.getLong(4),
                        rs.getBigDecimal(5)),
                range.from(), range.to());
    }

    private List<Share> shares(String column, String paidInRange, Range range) {
        return jdbc.query("SELECT " + column + ", count(*), sum(p.amount) " + paidInRange
                        + " GROUP BY 1 ORDER BY 3 DESC",
                (rs, row) -> new Share(rs.getString(1), rs.getLong(2), rs.getBigDecimal(3)),
                range.from(), range.to());
    }
}
