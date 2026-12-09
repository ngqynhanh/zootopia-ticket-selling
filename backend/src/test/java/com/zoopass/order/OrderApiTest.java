package com.zoopass.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.zoopass.security.JwtService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestUsers;
import com.zoopass.user.Role;
import com.zoopass.user.User;
import com.zoopass.user.UserRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Individual orders: server-side pricing, booking rules, mock payment, cancellation, expiry, access. */
@IntegrationTest
@RecordApplicationEvents
class OrderApiTest {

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
    private OrderService orderService;
    @Autowired
    private ApplicationEvents events;

    private TestUsers users;
    private User customer;
    private String bearer;
    private final LocalDate tomorrow = LocalDate.now(OrderRules.ZOO_ZONE).plusDays(1);

    @BeforeEach
    void setUp() {
        users = new TestUsers(userRepository, passwordEncoder, jwtService);
        customer = users.create(Role.CUSTOMER);
        bearer = users.bearer(customer);
    }

    @Test
    void pricesComeFromTheCatalogAndPayingMakesTheOrderPaid() throws Exception {
        String body = create(bearer, """
                {"visitDate":"%s","policyAccepted":true,"items":[
                  {"ticketTypeId":%d,"quantity":2},{"ticketTypeId":%d,"quantity":1},
                  {"ticketTypeId":%d,"quantity":2},{"ticketTypeId":%d,"quantity":1}]}
                """.formatted(tomorrow, type("GATE_ADULT"), type("GATE_CHILD"), type("TRAIN_ADULT"),
                type("GATE_ADULT")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.type").value("INDIVIDUAL"))
                .andExpect(jsonPath("$.status").value("PENDING_PAYMENT"))
                .andExpect(jsonPath("$.orderCode").value(org.hamcrest.Matchers.startsWith("ZP")))
                .andExpect(jsonPath("$.contactEmail").value(customer.getEmail()))
                .andExpect(jsonPath("$.paymentDeadline").exists())
                .andExpect(jsonPath("$.items.length()").value(3)) // the two GATE_ADULT lines were merged
                .andExpect(jsonPath("$.group").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        // 3 x 60 000 + 40 000 + 2 x 30 000
        assertMoney(body, "$.totalAmount", "280000");
        assertMoney(body, "$.nextPayment", "280000");
        long id = id(body);

        String paid = mockMvc.perform(post("/api/v1/orders/" + id + "/pay").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PAID"))
                .andReturn().getResponse().getContentAsString();
        assertMoney(paid, "$.paidAmount", "280000");
        assertMoney(paid, "$.nextPayment", "0");
        assertThat(events.stream(OrderStatusChangedEvent.class))
                .contains(new OrderStatusChangedEvent(id, OrderType.INDIVIDUAL, OrderStatus.PENDING_PAYMENT,
                        OrderStatus.PAID));
        assertThat(jdbc.queryForObject("SELECT status FROM orders WHERE id = ?", String.class, id)).isEqualTo("PAID");

        mockMvc.perform(post("/api/v1/orders/" + id + "/pay").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isUnprocessableEntity());
        mockMvc.perform(post("/api/v1/orders/" + id + "/cancel").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isUnprocessableEntity());
    }

    @Test
    void bookingRulesAreEnforced() throws Exception {
        // infant without an adult
        create(bearer, order(tomorrow, type("GATE_INFANT"), 1))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("items"));
        // tours need at least 6 tickets
        create(bearer, """
                {"visitDate":"%s","policyAccepted":true,"items":[
                  {"ticketTypeId":%d,"quantity":1},{"ticketTypeId":%d,"quantity":5}]}
                """.formatted(tomorrow, type("GATE_ADULT"), type("TOUR_PRIVATE")))
                .andExpect(status().isBadRequest());
        // more than 30 days ahead
        create(bearer, order(tomorrow.plusDays(30), type("GATE_ADULT"), 1))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("visitDate"));
        // policy not accepted
        create(bearer, order(tomorrow, type("GATE_ADULT"), 1).replace("true", "false"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("policyAccepted"));
        // a line with both a ticket type and a combo
        create(bearer, """
                {"visitDate":"%s","policyAccepted":true,"items":[{"ticketTypeId":%d,"comboId":%d,"quantity":2}]}
                """.formatted(tomorrow, type("GATE_ADULT"), combo("COMBO_09")))
                .andExpect(status().isBadRequest());
        // unknown ticket type
        create(bearer, order(tomorrow, 999_999L, 1)).andExpect(status().isBadRequest());
    }

    @Test
    void combosArePricedPerPerson() throws Exception {
        String body = create(bearer, """
                {"visitDate":"%s","policyAccepted":true,"items":[{"comboId":%d,"quantity":2}]}
                """.formatted(tomorrow, combo("COMBO_09")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.items[0].category").value("COMBO"))
                .andReturn().getResponse().getContentAsString();
        assertMoney(body, "$.totalAmount", "240000");
    }

    @Test
    void ownersAndStaffCanReadAndCancelOthersCannot() throws Exception {
        long id = id(create(bearer, order(tomorrow, type("GATE_ADULT"), 1)).andReturn().getResponse().getContentAsString());
        String staff = users.bearer(Role.STAFF);

        // Staff accounts do not buy tickets
        create(staff, order(tomorrow, type("GATE_ADULT"), 1)).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/v1/group-bookings").header(HttpHeaders.AUTHORIZATION, users.bearer(Role.MANAGER))
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"visitDate":"%s","category":"STANDARD","organizationName":"Công ty A",
                                 "contactName":"Anh B","contactPhone":"0901234567","policyAccepted":true,
                                 "items":[{"ticketTypeId":%d,"visitorGroup":"ADULT","quantity":10}]}
                                """.formatted(tomorrow, type("GATE_ADULT"))))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/orders/" + id).header(HttpHeaders.AUTHORIZATION, users.bearer(Role.CUSTOMER)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/orders/" + id)).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/orders/" + id).header(HttpHeaders.AUTHORIZATION, staff))
                .andExpect(status().isOk());
        // Staff only collect the cash balance of a group order, never pay for a customer
        mockMvc.perform(post("/api/v1/orders/" + id + "/pay").header(HttpHeaders.AUTHORIZATION, staff))
                .andExpect(status().isUnprocessableEntity());
        mockMvc.perform(post("/api/v1/orders/" + id + "/pay").header(HttpHeaders.AUTHORIZATION, users.bearer(Role.CUSTOMER)))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/orders/me").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1));
        mockMvc.perform(get("/api/v1/orders").param("q", jdbc.queryForObject(
                                "SELECT order_code FROM orders WHERE id = ?", String.class, id))
                        .header(HttpHeaders.AUTHORIZATION, staff))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1));
        mockMvc.perform(get("/api/v1/orders").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/orders/" + id + "/cancel").header(HttpHeaders.AUTHORIZATION, bearer)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Đổi lịch\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"))
                .andExpect(jsonPath("$.cancelReason").value("Đổi lịch"))
                .andExpect(jsonPath("$.cancelledAt").exists());
    }

    @Test
    void unpaidOrdersExpireAfterTheDeadline() throws Exception {
        long id = id(create(bearer, order(tomorrow, type("GATE_ADULT"), 1)).andReturn().getResponse().getContentAsString());
        jdbc.update("UPDATE orders SET payment_deadline = now() - interval '1 minute' WHERE id = ?", id);

        mockMvc.perform(post("/api/v1/orders/" + id + "/pay").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isUnprocessableEntity());
        assertThat(orderService.expireOverdue()).isGreaterThanOrEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT status FROM orders WHERE id = ?", String.class, id))
                .isEqualTo("EXPIRED");
    }

    private ResultActions create(String auth, String json) throws Exception {
        return mockMvc.perform(post("/api/v1/orders").header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private static String order(LocalDate visitDate, long ticketTypeId, int quantity) {
        return """
                {"visitDate":"%s","policyAccepted":true,"items":[{"ticketTypeId":%d,"quantity":%d}]}
                """.formatted(visitDate, ticketTypeId, quantity);
    }

    private long type(String code) {
        return jdbc.queryForObject("SELECT id FROM ticket_types WHERE code = ?", Long.class, code);
    }

    private long combo(String code) {
        return jdbc.queryForObject("SELECT id FROM combos WHERE code = ?", Long.class, code);
    }

    static long id(String json) {
        return ((Number) JsonPath.read(json, "$.id")).longValue();
    }

    static void assertMoney(String json, String path, String expected) {
        Object value = JsonPath.read(json, path);
        assertThat(new BigDecimal(value.toString())).isEqualByComparingTo(expected);
    }
}
