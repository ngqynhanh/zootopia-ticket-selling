package com.zoopass.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zoopass.payment.vnpay.VnPaySigner;
import com.zoopass.security.JwtService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestUsers;
import com.zoopass.user.Role;
import com.zoopass.user.User;
import com.zoopass.user.UserRepository;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

/** VNPay sandbox flow with a fake merchant: link, IPN, browser return, and what is refused. */
@IntegrationTest
@RecordApplicationEvents
class VnPayApiTest {

    private static final String SECRET = "TEST-HASH-SECRET-NOT-REAL";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private ApplicationEvents events;

    private TestUsers users;
    private User owner;
    private String ownerBearer;

    @BeforeEach
    void setUp() {
        users = new TestUsers(userRepository, passwordEncoder, jwtService);
        owner = users.create(Role.CUSTOMER);
        ownerBearer = users.bearer(owner);
    }

    @Test
    void ownerPaysAnOrderAndTheIpnConfirmsItOnce() throws Exception {
        long orderId = order("PENDING_PAYMENT", "180000", "0");

        JsonNode link = createLink(orderId, ownerBearer);
        assertThat(link.get("purpose").asText()).isEqualTo("FULL");
        assertThat(link.get("amount").decimalValue()).isEqualByComparingTo("180000");
        Map<String, String> sent = query(link.get("paymentUrl").asText());
        assertThat(link.get("paymentUrl").asText()).startsWith("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?");
        assertThat(sent).containsEntry("vnp_Amount", "18000000")
                .containsEntry("vnp_TmnCode", "ZOOTEST1")
                .containsEntry("vnp_Command", "pay")
                .containsEntry("vnp_CurrCode", "VND")
                .containsEntry("vnp_TxnRef", link.get("transactionRef").asText());
        assertThat(VnPaySigner.isValid(sent, SECRET)).as("our own signature").isTrue();

        Map<String, String> answer = vnpayAnswer(sent, "00");
        mockMvc.perform(ipn(answer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        assertThat(paymentStatus(link)).isEqualTo("SUCCESS");
        assertThat(events.stream(PaymentSucceededEvent.class)).singleElement().satisfies(event -> {
            assertThat(event.orderId()).isEqualTo(orderId);
            assertThat(event.purpose()).isEqualTo(PaymentPurpose.FULL);
            assertThat(event.amount()).isEqualByComparingTo("180000");
        });

        // VNPay retries, or the browser returns after the IPN: nothing changes twice
        mockMvc.perform(ipn(answer)).andExpect(jsonPath("$.RspCode").value("02"));
        mockMvc.perform(get("/api/v1/payments/vnpay/return").params(toParams(answer)))
                .andExpect(status().isFound())
                .andExpect(header().string(HttpHeaders.LOCATION,
                        "http://localhost:5173/payment/result?status=SUCCESS&orderId=" + orderId));
        assertThat(events.stream(PaymentSucceededEvent.class)).hasSize(1);

        mockMvc.perform(get("/api/v1/orders/" + orderId + "/payments").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("SUCCESS"))
                .andExpect(jsonPath("$[0].gatewayTxnNo").value("14012345"));
    }

    @Test
    void cancellingOnVnPayReturnsTheCustomerToTheResultPage() throws Exception {
        long orderId = order("PENDING_PAYMENT", "60000", "0");
        JsonNode link = createLink(orderId, ownerBearer);

        // No login needed: VNPay redirects the browser here
        mockMvc.perform(get("/api/v1/payments/vnpay/return")
                        .params(toParams(vnpayAnswer(query(link.get("paymentUrl").asText()), "24"))))
                .andExpect(status().isFound())
                .andExpect(header().string(HttpHeaders.LOCATION,
                        "http://localhost:5173/payment/result?status=FAILED&orderId=" + orderId));
        assertThat(paymentStatus(link)).isEqualTo("CANCELLED");
        assertThat(events.stream(PaymentSucceededEvent.class)).isEmpty();
    }

    @Test
    void forgedOrWrongCallbacksAreRejected() throws Exception {
        long orderId = order("PENDING_PAYMENT", "60000", "0");
        JsonNode link = createLink(orderId, ownerBearer);
        Map<String, String> sent = query(link.get("paymentUrl").asText());

        Map<String, String> forged = vnpayAnswer(sent, "00");
        forged.put("vnp_Amount", "100"); // changed after signing
        mockMvc.perform(ipn(forged)).andExpect(jsonPath("$.RspCode").value("97"));

        Map<String, String> wrongAmount = new HashMap<>(sent);
        wrongAmount.put("vnp_Amount", "100");
        mockMvc.perform(ipn(vnpayAnswer(wrongAmount, "00"))).andExpect(jsonPath("$.RspCode").value("04"));

        Map<String, String> unknown = new HashMap<>(sent);
        unknown.put("vnp_TxnRef", "NOPE-123");
        mockMvc.perform(ipn(vnpayAnswer(unknown, "00"))).andExpect(jsonPath("$.RspCode").value("01"));

        mockMvc.perform(get("/api/v1/payments/vnpay/return").params(toParams(forged)))
                .andExpect(header().string(HttpHeaders.LOCATION,
                        "http://localhost:5173/payment/result?status=INVALID"));
        assertThat(paymentStatus(link)).isEqualTo("PENDING");
    }

    @Test
    void theGroupBalanceIsNotPaidOnline() throws Exception {
        long orderId = order("CONFIRMED", "5000000", "1500000");
        mockMvc.perform(post("/api/v1/orders/" + orderId + "/payments/vnpay").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isUnprocessableEntity());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM payments WHERE order_id = ?", Integer.class, orderId))
                .isZero();
    }

    @Test
    void onlyTheOwnerPaysAndOnlyWhatIsDue() throws Exception {
        long orderId = order("PENDING_PAYMENT", "60000", "0");
        mockMvc.perform(post("/api/v1/orders/" + orderId + "/payments/vnpay")
                        .header(HttpHeaders.AUTHORIZATION, users.bearer(Role.CUSTOMER)))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/v1/orders/" + orderId + "/payments/vnpay"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/orders/" + orderId + "/payments")
                        .header(HttpHeaders.AUTHORIZATION, users.bearer(Role.CUSTOMER)))
                .andExpect(status().isForbidden());

        long paid = order("PAID", "60000", "60000");
        mockMvc.perform(post("/api/v1/orders/" + paid + "/payments/vnpay").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isUnprocessableEntity());

        long late = order("PENDING_PAYMENT", "60000", "0");
        jdbc.update("UPDATE orders SET payment_deadline = now() - interval '1 minute' WHERE id = ?", late);
        mockMvc.perform(post("/api/v1/orders/" + late + "/payments/vnpay").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value("Đơn hàng đã quá hạn thanh toán"));
    }

    // ----- helpers ---------------------------------------------------------------------------------

    private long order(String status, String total, String paid) {
        return jdbc.queryForObject("""
                INSERT INTO orders (order_code, user_id, order_type, status, visit_date, subtotal, total_amount,
                                    paid_amount, contact_email)
                VALUES (?, ?, 'INDIVIDUAL', ?, CURRENT_DATE + 3, ?::numeric, ?::numeric, ?::numeric, 'buyer@zoopass.test')
                RETURNING id
                """, Long.class, "ZP" + (System.nanoTime() % 1_000_000_000L), owner.getId(), status, total, total,
                paid);
    }

    private JsonNode createLink(long orderId, String bearer) throws Exception {
        String body = mockMvc.perform(post("/api/v1/orders/" + orderId + "/payments/vnpay")
                        .header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body);
    }

    private String paymentStatus(JsonNode link) {
        return jdbc.queryForObject("SELECT status FROM payments WHERE id = ?", String.class,
                link.get("paymentId").asLong());
    }

    /** What VNPay sends back for our request: the same fields plus its result, signed with the merchant secret. */
    private static Map<String, String> vnpayAnswer(Map<String, String> sent, String responseCode) {
        Map<String, String> fields = new HashMap<>();
        fields.put("vnp_TmnCode", sent.get("vnp_TmnCode"));
        fields.put("vnp_Amount", sent.get("vnp_Amount"));
        fields.put("vnp_TxnRef", sent.get("vnp_TxnRef"));
        fields.put("vnp_OrderInfo", sent.get("vnp_OrderInfo"));
        fields.put("vnp_BankCode", "NCB");
        fields.put("vnp_PayDate", "20261206101500");
        fields.put("vnp_TransactionNo", "14012345");
        fields.put("vnp_ResponseCode", responseCode);
        fields.put("vnp_TransactionStatus", "00".equals(responseCode) ? "00" : "02");
        Map<String, String> signed = new HashMap<>(fields);
        signed.put(VnPaySigner.SECURE_HASH, query(VnPaySigner.paymentUrl("x", fields, SECRET)).get(VnPaySigner.SECURE_HASH));
        signed.put(VnPaySigner.SECURE_HASH_TYPE, "HmacSHA512");
        return signed;
    }

    private static MockHttpServletRequestBuilder ipn(Map<String, String> params) {
        return get("/api/v1/payments/vnpay/ipn").params(toParams(params));
    }

    private static MultiValueMap<String, String> toParams(Map<String, String> map) {
        MultiValueMap<String, String> params = new LinkedMultiValueMap<>();
        map.forEach(params::add);
        return params;
    }

    private static Map<String, String> query(String url) {
        Map<String, String> params = new HashMap<>();
        for (String pair : URI.create(url).getRawQuery().split("&")) {
            String[] kv = pair.split("=", 2);
            params.put(URLDecoder.decode(kv[0], StandardCharsets.UTF_8), URLDecoder.decode(kv[1], StandardCharsets.UTF_8));
        }
        return params;
    }
}
