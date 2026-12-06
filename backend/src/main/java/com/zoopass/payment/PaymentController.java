package com.zoopass.payment;

import com.zoopass.config.AppProperties;
import com.zoopass.payment.dto.PaymentResponse;
import com.zoopass.payment.dto.VnPayLinkResponse;
import com.zoopass.payment.vnpay.VnPayResult;
import com.zoopass.payment.vnpay.VnPayService;
import com.zoopass.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.UriComponentsBuilder;

/** Online payment of orders through VNPay (sandbox). */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "Payments", description = "VNPay payment links and callbacks")
public class PaymentController {

    private static final Logger log = LoggerFactory.getLogger(PaymentController.class);

    private final VnPayService vnPay;
    private final PaymentQueryService queries;
    private final String frontendUrl;

    public PaymentController(VnPayService vnPay, PaymentQueryService queries,
                             AppProperties appProperties) {
        this.vnPay = vnPay;
        this.queries = queries;
        this.frontendUrl = appProperties.frontendUrl();
    }

    @Operation(summary = "Create a VNPay payment link for what the order owes now (owner)")
    @PostMapping("/orders/{orderId}/payments/vnpay")
    @ResponseStatus(HttpStatus.CREATED)
    public VnPayLinkResponse createVnPayLink(@AuthenticationPrincipal CurrentUser user, @PathVariable Long orderId,
                                             HttpServletRequest request) {
        return vnPay.createLink(user, orderId, clientIp(request));
    }

    @Operation(summary = "Payments of an order, newest first (owner or staff)")
    @GetMapping("/orders/{orderId}/payments")
    public List<PaymentResponse> ofOrder(@AuthenticationPrincipal CurrentUser user, @PathVariable Long orderId) {
        return queries.ofOrder(user, orderId);
    }

    @Operation(summary = "VNPay IPN: server-to-server payment result (called by VNPay, public)")
    @GetMapping("/payments/vnpay/ipn")
    public Map<String, String> ipn(@RequestParam Map<String, String> params) {
        VnPayResult result;
        try {
            result = vnPay.handleCallback(params);
        } catch (RuntimeException e) {
            // VNPay retries when it does not get 00/02; never leak details to it.
            log.error("VNPay IPN failed", e);
            return Map.of("RspCode", "99", "Message", "Unknown error");
        }
        return Map.of("RspCode", result.rspCode(), "Message", result.message());
    }

    @Operation(summary = "VNPay return URL: settles the payment if the IPN has not, then redirects the browser "
            + "to the frontend page /payment/result?status=SUCCESS|FAILED|INVALID&orderId=")
    @GetMapping("/payments/vnpay/return")
    public ResponseEntity<Void> browserReturn(@RequestParam Map<String, String> params) {
        VnPayResult result = vnPay.handleCallback(params);
        String status = switch (result.rspCode()) {
            case "00", "02" -> result.paid() ? "SUCCESS" : "FAILED";
            default -> "INVALID";
        };
        UriComponentsBuilder target = UriComponentsBuilder.fromUriString(frontendUrl)
                .path("/payment/result").queryParam("status", status);
        if (result.orderId() != null) {
            target.queryParam("orderId", result.orderId());
        }
        return ResponseEntity.status(HttpStatus.FOUND).location(URI.create(target.toUriString())).build();
    }

    /** The browser's address as seen by VNPay; behind a proxy the first X-Forwarded-For entry. */
    private static String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}
