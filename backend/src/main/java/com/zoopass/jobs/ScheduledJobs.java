package com.zoopass.jobs;

import com.zoopass.auth.UserTokenRepository;
import com.zoopass.order.OrderService;
import com.zoopass.order.VisitReminderService;
import com.zoopass.payment.PaymentRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;

/**
 * All daily / hourly background jobs in one place (times in zoo time, Asia/Ho_Chi_Minh). Each cron can be
 * changed or switched off ({@code -}) under {@code app.jobs.*}. The per-minute expiry of unpaid individual
 * orders lives in {@code OrderExpiryJob}.
 *
 * <table>
 *   <tr><th>Job</th><th>Default</th><th>What it does</th></tr>
 *   <tr><td>visit reminders</td><td>18:00 daily</td><td>email tomorrow's visitors</td></tr>
 *   <tr><td>group expiry</td><td>00:05 daily</td><td>expire group orders past their visit date without a deposit</td></tr>
 *   <tr><td>stale payments</td><td>hourly</td><td>cancel VNPay links left PENDING for over a day</td></tr>
 *   <tr><td>token cleanup</td><td>03:30 daily</td><td>delete used/expired login, verification and reset tokens older than 7 days</td></tr>
 * </table>
 */
@Configuration
@EnableScheduling
public class ScheduledJobs {

    private static final Logger log = LoggerFactory.getLogger(ScheduledJobs.class);
    private static final String ZONE = "Asia/Ho_Chi_Minh";
    static final Duration STALE_PAYMENT_AGE = Duration.ofDays(1);
    static final Duration TOKEN_RETENTION = Duration.ofDays(7);

    private final VisitReminderService reminders;
    private final OrderService orders;
    private final PaymentRepository payments;
    private final UserTokenRepository tokens;
    private final Clock clock;

    public ScheduledJobs(VisitReminderService reminders, OrderService orders, PaymentRepository payments,
                         UserTokenRepository tokens, Clock clock) {
        this.reminders = reminders;
        this.orders = orders;
        this.payments = payments;
        this.tokens = tokens;
        this.clock = clock;
    }

    @Scheduled(cron = "${app.jobs.visit-reminder-cron:0 0 18 * * *}", zone = ZONE)
    public int sendVisitReminders() {
        return reminders.remindTomorrowsVisitors();
    }

    @Scheduled(cron = "${app.jobs.group-expiry-cron:0 5 0 * * *}", zone = ZONE)
    public int expireUnconfirmedGroups() {
        return orders.expireUnconfirmedGroups();
    }

    @Scheduled(cron = "${app.jobs.stale-payment-cron:0 0 * * * *}", zone = ZONE)
    @Transactional
    public int cancelStalePayments() {
        int cancelled = payments.cancelPendingCreatedBefore(clock.instant().minus(STALE_PAYMENT_AGE));
        if (cancelled > 0) {
            log.info("Cancelled {} VNPay payment link(s) never completed", cancelled);
        }
        return cancelled;
    }

    @Scheduled(cron = "${app.jobs.token-cleanup-cron:0 30 3 * * *}", zone = ZONE)
    @Transactional
    public int deleteStaleTokens() {
        Instant cutoff = clock.instant().minus(TOKEN_RETENTION);
        int deleted = tokens.deleteStale(cutoff);
        if (deleted > 0) {
            log.info("Deleted {} stale user token(s)", deleted);
        }
        return deleted;
    }
}
