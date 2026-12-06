package com.zoopass.payment;

import static org.assertj.core.api.Assertions.assertThat;

import com.zoopass.payment.vnpay.VnPaySigner;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** VNPay 2.1.0 signing: sorted, form-encoded fields signed with HMAC-SHA512. */
class VnPaySignerTest {

    private static final String SECRET = "TESTSECRET";

    @Test
    void fieldsAreSortedEncodedAndEmptyOnesDropped() {
        Map<String, String> fields = new LinkedHashMap<>();
        fields.put("vnp_TxnRef", "ZP1-ABC");
        fields.put("vnp_OrderInfo", "Thanh toan don ZP1");
        fields.put("vnp_BankCode", "");
        fields.put("vnp_Amount", "5000000");

        assertThat(VnPaySigner.canonicalQuery(fields))
                .isEqualTo("vnp_Amount=5000000&vnp_OrderInfo=Thanh+toan+don+ZP1&vnp_TxnRef=ZP1-ABC");
    }

    @Test
    void signatureMatchesAnIndependentHmacSha512() {
        // Reference value from: printf '%s' '<query>' | openssl dgst -sha512 -hmac 'TESTSECRET'
        String url = VnPaySigner.paymentUrl("https://pay.test/vpcpay.html",
                Map.of("vnp_Amount", "5000000", "vnp_OrderInfo", "Thanh toan don ZP1", "vnp_TxnRef", "ZP1-ABC"),
                SECRET);
        assertThat(url).isEqualTo("https://pay.test/vpcpay.html?vnp_Amount=5000000"
                + "&vnp_OrderInfo=Thanh+toan+don+ZP1&vnp_TxnRef=ZP1-ABC&vnp_SecureHash="
                + "c57f55fdbb752452afd9c242a0505564228f2387f0e722628ec60e82fa6a0951"
                + "a2284ab3f621a634f88bcf09fd402c28b622b2854252126c4c90c4cd493b61ae");
    }

    @Test
    void callbacksAreAcceptedOnlyWithTheRightSignature() {
        Map<String, String> params = signed(Map.of("vnp_Amount", "5000000", "vnp_TxnRef", "ZP1-ABC",
                "vnp_ResponseCode", "00"));
        params.put(VnPaySigner.SECURE_HASH_TYPE, "HmacSHA512"); // not part of the signed data
        params.put("utm_source", "x");                          // non-vnp fields are ignored
        assertThat(VnPaySigner.isValid(params, SECRET)).isTrue();
        assertThat(VnPaySigner.isValid(params, "OTHER-SECRET")).isFalse();

        params.put("vnp_Amount", "100"); // tampered
        assertThat(VnPaySigner.isValid(params, SECRET)).isFalse();

        params.remove(VnPaySigner.SECURE_HASH);
        assertThat(VnPaySigner.isValid(params, SECRET)).isFalse();
    }

    private static Map<String, String> signed(Map<String, String> fields) {
        String url = VnPaySigner.paymentUrl("x", fields, SECRET);
        Map<String, String> params = new HashMap<>(fields);
        params.put(VnPaySigner.SECURE_HASH, url.substring(url.indexOf(VnPaySigner.SECURE_HASH + "=")
                + VnPaySigner.SECURE_HASH.length() + 1));
        return params;
    }
}
