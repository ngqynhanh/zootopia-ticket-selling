package com.zoopass.order;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.notification.EmailService;
import com.zoopass.notification.EmailTemplates;
import com.zoopass.user.User;
import com.zoopass.user.UserRepository;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Emails a reminder the evening before the visit to every paid or confirmed order visiting tomorrow:
 * date, opening hours, gates and parking, and a reminder to bring the QR e-ticket.
 *
 * <p>Each reminder sent is written to the audit log ({@code VISIT_REMINDER_SENT}), and orders already reminded
 * are skipped, so running the job again (a restart, a second instance, a manual run) sends no duplicates. One
 * failing address is logged and does not stop the others.
 */
@Service
public class VisitReminderService {

    private static final Logger log = LoggerFactory.getLogger(VisitReminderService.class);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("EEEE, dd/MM/yyyy",
            Locale.forLanguageTag("vi-VN"));
    private static final List<OrderStatus> VISITING = List.of(OrderStatus.PAID, OrderStatus.CONFIRMED);

    private final OrderRepository orders;
    private final UserRepository users;
    private final EmailService emailService;
    private final EmailTemplates templates;
    private final AuditLogService auditLog;
    private final JdbcTemplate jdbc;
    private final Clock clock;

    public VisitReminderService(OrderRepository orders, UserRepository users, EmailService emailService,
                                EmailTemplates templates, AuditLogService auditLog, JdbcTemplate jdbc, Clock clock) {
        this.orders = orders;
        this.users = users;
        this.emailService = emailService;
        this.templates = templates;
        this.auditLog = auditLog;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** @return how many reminders were sent for tomorrow's visits (zoo time) */
    @Transactional(readOnly = true)
    public int remindTomorrowsVisitors() {
        LocalDate tomorrow = LocalDate.now(clock.withZone(OrderRules.ZOO_ZONE)).plusDays(1);
        List<Order> visiting = orders.findByStatusInAndVisitDate(VISITING, tomorrow);
        Set<Long> reminded = alreadyReminded(visiting);
        int sent = 0;
        for (Order order : visiting) {
            if (reminded.contains(order.getId())) {
                continue;
            }
            String name = users.findById(order.getUserId()).map(User::getFullName).orElse("quý khách");
            String date = DATE.format(tomorrow);
            String text = "Xin chào " + name + ",\n\n"
                    + "Hẹn gặp bạn tại Thảo Cầm Viên vào " + date + " (đơn " + order.getOrderCode() + ").\n"
                    + "- Giờ mở cửa: 7:00 – 18:30.\n"
                    + "- Cổng vào: cổng chính hoặc cổng phụ Nguyễn Bỉnh Khiêm, cổng Nguyễn Thị Minh Khai.\n"
                    + "- Mang theo mã QR vé điện tử (tối đa 4 người mỗi lần quét).\n";
            try {
                emailService.sendHtml(order.getContactEmail(), "ZooPass - Nhắc lịch tham quan ngày mai", text,
                        templates.render("visit-reminder", Map.of("name", name, "date", date,
                                "orderCode", order.getOrderCode())));
            } catch (RuntimeException e) {
                log.warn("Visit reminder for order {} could not be sent", order.getOrderCode(), e);
                continue;
            }
            auditLog.record(AuditAction.VISIT_REMINDER_SENT, OrderWorkflow.ENTITY, order.getId(), null,
                    Map.of("visitDate", tomorrow.toString()));
            sent++;
        }
        if (sent > 0) {
            log.info("Sent {} visit reminder(s) for {}", sent, tomorrow);
        }
        return sent;
    }

    private Set<Long> alreadyReminded(List<Order> visiting) {
        if (visiting.isEmpty()) {
            return Set.of();
        }
        Long[] ids = visiting.stream().map(Order::getId).toArray(Long[]::new);
        return Set.copyOf(jdbc.queryForList("""
                SELECT DISTINCT entity_id FROM audit_logs
                WHERE action = 'VISIT_REMINDER_SENT' AND entity_type = ? AND entity_id = ANY (?)
                """, Long.class, OrderWorkflow.ENTITY, ids));
    }
}
