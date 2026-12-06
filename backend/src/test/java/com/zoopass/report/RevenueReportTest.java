package com.zoopass.report;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zoopass.security.JwtService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestUsers;
import com.zoopass.user.Role;
import com.zoopass.user.User;
import com.zoopass.user.UserRepository;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Revenue reports. The data is placed in March 2020, a range no other test writes to, so totals are exact.
 */
@IntegrationTest
class RevenueReportTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private JwtService jwtService;

    private TestUsers users;
    private String managerBearer;
    private static boolean seeded;

    @BeforeEach
    void setUp() {
        users = new TestUsers(userRepository, passwordEncoder, jwtService);
        managerBearer = users.bearer(Role.MANAGER);
        if (!seeded) {
            seed(users.create(Role.CUSTOMER));
            seeded = true;
        }
    }

    /**
     * 10/03: individual order 120 000 paid in full (2 adult tickets).
     * 10/03 23:30 and 11/03 00:30 (Vietnam time): a group order's deposit 300 000 and balance 700 000.
     * 12/03: a failed payment, which must not count.
     */
    private void seed(User owner) {
        long individual = order(owner, "INDIVIDUAL", "PAID", "2020-03-10", 120000);
        item(individual, "GATE_ADULT", 2, 120000);
        payment(individual, 120000, "FULL", "SUCCESS", "2020-03-10 09:00:00+07");

        long group = order(owner, "GROUP", "PAID", "2020-03-11", 1000000);
        item(group, "GATE_CHILD", 25, 1000000);
        payment(group, 300000, "DEPOSIT", "SUCCESS", "2020-03-10 23:30:00+07");
        payment(group, 700000, "REMAINING", "SUCCESS", "2020-03-11 00:30:00+07");
        payment(group, 999000, "REMAINING", "FAILED", null);
    }

    @Test
    void dailyRevenueCountsOnlyReceivedMoneyByVietnamDate() throws Exception {
        mockMvc.perform(get("/api/v1/reports/revenue").header(HttpHeaders.AUTHORIZATION, managerBearer)
                        .param("from", "2020-03-09").param("to", "2020-03-12"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.totalRevenue").value(1120000.0))
                .andExpect(jsonPath("$.summary.payments").value(3))
                .andExpect(jsonPath("$.summary.orders").value(2))
                .andExpect(jsonPath("$.summary.averagePerOrder").value(560000.0))
                .andExpect(jsonPath("$.summary.byOrderType[0].key").value("GROUP"))
                .andExpect(jsonPath("$.summary.byOrderType[0].revenue").value(1000000.0))
                .andExpect(jsonPath("$.summary.byPurpose.length()").value(3))
                // every day of the range is present, empty days with zero
                .andExpect(jsonPath("$.series.length()").value(4))
                .andExpect(jsonPath("$.series[0].revenue").value(0))
                .andExpect(jsonPath("$.series[1].period").value("2020-03-10"))
                .andExpect(jsonPath("$.series[1].revenue").value(420000.0))   // 120 000 + deposit at 23:30
                .andExpect(jsonPath("$.series[2].revenue").value(700000.0))   // 00:30 belongs to 11/03
                .andExpect(jsonPath("$.series[3].revenue").value(0));
    }

    @Test
    void monthlyRevenueAndSalesByProduct() throws Exception {
        mockMvc.perform(get("/api/v1/reports/revenue").header(HttpHeaders.AUTHORIZATION, managerBearer)
                        .param("from", "2020-02-01").param("to", "2020-03-31").param("groupBy", "MONTH"))
                .andExpect(jsonPath("$.series.length()").value(2))
                .andExpect(jsonPath("$.series[0].period").value("2020-02-01"))
                .andExpect(jsonPath("$.series[0].revenue").value(0))
                .andExpect(jsonPath("$.series[1].revenue").value(1120000.0));

        mockMvc.perform(get("/api/v1/reports/revenue/by-product").header(HttpHeaders.AUTHORIZATION, managerBearer)
                        .param("from", "2020-03-01").param("to", "2020-03-31"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].code").value("GATE_CHILD"))
                .andExpect(jsonPath("$[0].quantity").value(25))
                .andExpect(jsonPath("$[1].code").value("GATE_ADULT"))
                .andExpect(jsonPath("$[1].sales").value(120000.0));
    }

    @Test
    void csvExportOpensInExcel() throws Exception {
        byte[] body = mockMvc.perform(get("/api/v1/reports/revenue/export")
                        .header(HttpHeaders.AUTHORIZATION, managerBearer)
                        .param("from", "2020-03-10").param("to", "2020-03-11"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"zoopass-revenue-2020-03-10_2020-03-11.csv\""))
                .andReturn().getResponse().getContentAsByteArray();
        String csv = new String(body, StandardCharsets.UTF_8);
        assertThat(csv).startsWith("﻿Kỳ,Số đơn,Số giao dịch,Doanh thu (VND)\r\n")
                .contains("2020-03-10,2,2,420000.00\r\n", "2020-03-11,1,1,700000.00\r\n");
    }

    @Test
    void onlyManagersAndAdminsSeeReportsAndRangesAreChecked() throws Exception {
        mockMvc.perform(get("/api/v1/reports/revenue").header(HttpHeaders.AUTHORIZATION, users.bearer(Role.STAFF)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/reports/revenue").header(HttpHeaders.AUTHORIZATION, users.bearer(Role.ADMIN)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.series.length()").value(30));   // default: last 30 days
        mockMvc.perform(get("/api/v1/reports/revenue").header(HttpHeaders.AUTHORIZATION, managerBearer)
                        .param("from", "2020-03-12").param("to", "2020-03-10"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("from"));
        mockMvc.perform(get("/api/v1/reports/revenue").header(HttpHeaders.AUTHORIZATION, managerBearer)
                        .param("from", "2019-01-01").param("to", "2020-03-10"))
                .andExpect(status().isBadRequest());
    }

    private long order(User owner, String type, String status, String visitDate, int total) {
        return jdbc.queryForObject("""
                INSERT INTO orders (order_code, user_id, order_type, status, visit_date, subtotal, total_amount,
                                    paid_amount, contact_email)
                VALUES (?, ?, ?, ?, ?::date, ?, ?, ?, 'report@zoopass.test') RETURNING id
                """, Long.class, "ZR" + (System.nanoTime() % 1_000_000_000L), owner.getId(), type, status, visitDate,
                total, total, total);
    }

    private void item(long orderId, String ticketTypeCode, int quantity, int lineTotal) {
        jdbc.update("""
                INSERT INTO order_items (order_id, ticket_type_id, quantity, unit_price, line_total)
                SELECT ?, id, ?, ? / ?, ? FROM ticket_types WHERE code = ?
                """, orderId, quantity, lineTotal, quantity, lineTotal, ticketTypeCode);
    }

    private void payment(long orderId, int amount, String purpose, String status, String paidAt) {
        jdbc.update("""
                INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, paid_at)
                VALUES (?, ?, 'VNPAY', ?, ?, ?, ?::timestamptz)
                """, orderId, amount, purpose, status, "R" + System.nanoTime(), paidAt);
    }
}
