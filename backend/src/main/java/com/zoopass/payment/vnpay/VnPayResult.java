package com.zoopass.payment.vnpay;

/**
 * Outcome of a VNPay callback (IPN or browser return), with the answer VNPay expects from the IPN URL.
 *
 * @param rspCode VNPay IPN response code: 00 confirmed, 01 order not found, 02 already confirmed,
 *                04 invalid amount, 97 invalid signature, 99 other error
 * @param orderId the order, when the payment was found
 * @param paid    whether this callback (or an earlier one) recorded a successful payment
 */
public record VnPayResult(String rspCode, String message, Long orderId, boolean paid) {

    static VnPayResult invalidSignature() {
        return new VnPayResult("97", "Invalid signature", null, false);
    }

    static VnPayResult notFound() {
        return new VnPayResult("01", "Order not found", null, false);
    }
}
