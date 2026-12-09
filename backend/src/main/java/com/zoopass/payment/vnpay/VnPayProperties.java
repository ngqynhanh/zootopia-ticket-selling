package com.zoopass.payment.vnpay;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * VNPay settings ({@code app.vnpay.*}). The merchant code and hash secret come from the VNPay sandbox
 * registration (https://sandbox.vnpayment.vn/devreg/) and are passed as env VNPAY_TMN_CODE /
 * VNPAY_HASH_SECRET; they must never be committed.
 *
 * @param tmnCode    merchant (terminal) code
 * @param hashSecret HMAC-SHA512 key used to sign requests and check VNPay's answers
 * @param payUrl     VNPay payment page (sandbox by default)
 * @param returnUrl  where VNPay sends the customer's browser after paying: this API's
 *                   {@code /api/v1/payments/vnpay/return}
 * @param expireAfter how long a payment link stays usable
 */
@ConfigurationProperties(prefix = "app.vnpay")
public record VnPayProperties(
        String tmnCode,
        String hashSecret,
        @DefaultValue("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html") String payUrl,
        @DefaultValue("http://localhost:8080/api/v1/payments/vnpay/return") String returnUrl,
        @DefaultValue("15m") Duration expireAfter) {

    public boolean configured() {
        return tmnCode != null && !tmnCode.isBlank() && hashSecret != null && !hashSecret.isBlank();
    }
}
