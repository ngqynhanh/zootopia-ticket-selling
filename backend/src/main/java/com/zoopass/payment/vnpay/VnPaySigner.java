package com.zoopass.payment.vnpay;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Builds and checks VNPay 2.1.0 signatures: the {@code vnp_*} fields are sorted by name, URL-encoded and
 * joined as {@code key=value&...}; the HMAC-SHA512 of that string (hex) is {@code vnp_SecureHash}.
 */
public final class VnPaySigner {

    public static final String SECURE_HASH = "vnp_SecureHash";
    public static final String SECURE_HASH_TYPE = "vnp_SecureHashType";

    private VnPaySigner() {
    }

    /** The encoded, sorted query string of the given fields (empty values are left out, as VNPay does). */
    public static String canonicalQuery(Map<String, String> fields) {
        return new TreeMap<>(fields).entrySet().stream()
                .filter(e -> e.getValue() != null && !e.getValue().isEmpty())
                .map(e -> encode(e.getKey()) + "=" + encode(e.getValue()))
                .collect(Collectors.joining("&"));
    }

    /** Full payment URL: {@code payUrl?<sorted fields>&vnp_SecureHash=<hmac>}. */
    public static String paymentUrl(String payUrl, Map<String, String> fields, String secret) {
        String query = canonicalQuery(fields);
        return payUrl + "?" + query + "&" + SECURE_HASH + "=" + hmacSha512(secret, query);
    }

    /**
     * Checks the signature of parameters VNPay sent back (return URL or IPN). Only {@code vnp_*} fields count;
     * the hash fields themselves are excluded from the signed data. Compared in constant time.
     */
    public static boolean isValid(Map<String, String> params, String secret) {
        String received = params.get(SECURE_HASH);
        if (received == null || received.isBlank()) {
            return false;
        }
        Map<String, String> signed = new TreeMap<>();
        params.forEach((key, value) -> {
            if (key.startsWith("vnp_") && !key.equals(SECURE_HASH) && !key.equals(SECURE_HASH_TYPE)) {
                signed.put(key, value);
            }
        });
        String expected = hmacSha512(secret, canonicalQuery(signed));
        return MessageDigest.isEqual(expected.getBytes(StandardCharsets.US_ASCII),
                received.toLowerCase().getBytes(StandardCharsets.US_ASCII));
    }

    static String hmacSha512(String secret, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA512");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA512"));
            return HexFormat.of().formatHex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException | InvalidKeyException e) {
            throw new IllegalStateException("HmacSHA512 unavailable", e);
        }
    }

    /** Same encoding as VNPay's Java sample: form encoding (space as '+'), US-ASCII. */
    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.US_ASCII);
    }
}
