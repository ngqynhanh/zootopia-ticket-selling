package com.zoopass.support;

import com.zoopass.payment.vnpay.VnPaySigner;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

/** Plays the part of VNPay in tests: reads our payment URL and signs the answer VNPay would send back. */
public final class VnPayCallbacks {

    /** Same value as app.vnpay.hash-secret in application-test.yml. */
    public static final String SECRET = "TEST-HASH-SECRET-NOT-REAL";

    private VnPayCallbacks() {
    }

    /** The decoded query parameters of a payment URL. */
    public static Map<String, String> query(String url) {
        Map<String, String> params = new HashMap<>();
        for (String pair : URI.create(url).getRawQuery().split("&")) {
            String[] kv = pair.split("=", 2);
            params.put(URLDecoder.decode(kv[0], StandardCharsets.UTF_8),
                    URLDecoder.decode(kv[1], StandardCharsets.UTF_8));
        }
        return params;
    }

    /** VNPay's signed answer to a payment URL; response code 00 = paid, 24 = cancelled by the customer. */
    public static MultiValueMap<String, String> answer(String paymentUrl, String responseCode) {
        Map<String, String> sent = query(paymentUrl);
        Map<String, String> fields = new HashMap<>();
        for (String key : new String[] {"vnp_TmnCode", "vnp_Amount", "vnp_TxnRef", "vnp_OrderInfo"}) {
            fields.put(key, sent.get(key));
        }
        fields.put("vnp_BankCode", "NCB");
        fields.put("vnp_PayDate", "20261206101500");
        fields.put("vnp_TransactionNo", "14" + (System.nanoTime() % 1_000_000));
        fields.put("vnp_ResponseCode", responseCode);
        fields.put("vnp_TransactionStatus", "00".equals(responseCode) ? "00" : "02");
        fields.put(VnPaySigner.SECURE_HASH, query(VnPaySigner.paymentUrl("x", fields, SECRET)).get(VnPaySigner.SECURE_HASH));
        MultiValueMap<String, String> params = new LinkedMultiValueMap<>();
        fields.forEach(params::add);
        return params;
    }
}
