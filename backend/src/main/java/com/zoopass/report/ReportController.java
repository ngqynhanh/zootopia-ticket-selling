package com.zoopass.report;

import com.zoopass.report.RevenueReportService.Granularity;
import com.zoopass.report.RevenueReportService.ProductSales;
import com.zoopass.report.RevenueReportService.Range;
import com.zoopass.report.RevenueReportService.RevenuePoint;
import com.zoopass.report.RevenueReportService.RevenueSummary;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Revenue reports for the manager dashboard. Dates are Vietnam calendar days, both inclusive. */
@RestController
@RequestMapping("/api/v1/reports/revenue")
@Tag(name = "Reports", description = "Revenue for managers")
@PreAuthorize("hasAnyRole('MANAGER','ADMIN')")
public class ReportController {

    private final RevenueReportService reports;

    public ReportController(RevenueReportService reports) {
        this.reports = reports;
    }

    /** Summary plus the series, in one call for the dashboard. */
    public record RevenueReport(RevenueSummary summary, Granularity groupBy, List<RevenuePoint> series) {
    }

    @Operation(summary = "Revenue received (SUCCESS payments) by day or month, with totals by order type and "
            + "payment purpose. Default: last 30 days")
    @GetMapping
    public RevenueReport revenue(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "DAY") Granularity groupBy) {
        Range range = reports.range(from, to);
        return new RevenueReport(reports.summary(range), groupBy, reports.series(range, groupBy));
    }

    @Operation(summary = "Units and sales per ticket type / combo for fully paid orders, by visit date")
    @GetMapping("/by-product")
    public List<ProductSales> byProduct(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return reports.byProduct(reports.range(from, to));
    }

    @Operation(summary = "The revenue series as CSV (UTF-8 with BOM, opens correctly in Excel)")
    @GetMapping(path = "/export", produces = "text/csv")
    public ResponseEntity<byte[]> export(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "DAY") Granularity groupBy) {
        Range range = reports.range(from, to);
        StringBuilder csv = new StringBuilder("﻿Kỳ,Số đơn,Số giao dịch,Doanh thu (VND)\r\n");
        for (RevenuePoint point : reports.series(range, groupBy)) {
            csv.append(point.period()).append(',').append(point.orders()).append(',').append(point.payments())
                    .append(',').append(point.revenue().toPlainString()).append("\r\n");
        }
        String fileName = "zoopass-revenue-" + range.from() + "_" + range.to() + ".csv";
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(fileName).build().toString())
                .body(csv.toString().getBytes(StandardCharsets.UTF_8));
    }
}
