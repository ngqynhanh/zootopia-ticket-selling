package com.zoopass.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zoopass.security.JwtService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestUsers;
import com.zoopass.user.Role;
import com.zoopass.user.UserRepository;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The order module wired to the others: paying an order issues its e-ticket (individual orders here, VNPay in
 * {@link OrderVnPayFlowTest}), and reviewing a group's documents moves the group order on.
 */
@IntegrationTest
class OrderEndToEndTest {

    @Autowired MockMvc mockMvc;
    @Autowired UserRepository userRepository;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JwtService jwtService;
    @Autowired JdbcTemplate jdbc;

    @Test
    void individualOrderGetsItsTicketWhenPaid() throws Exception {
        TestUsers users = new TestUsers(userRepository, passwordEncoder, jwtService);
        String bearer = users.bearer(Role.CUSTOMER);
        String body = mockMvc.perform(post("/api/v1/orders").header(HttpHeaders.AUTHORIZATION, bearer)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"visitDate":"%s","policyAccepted":true,"items":[{"ticketTypeId":%d,"quantity":3}]}
                                """.formatted(LocalDate.now(OrderRules.ZOO_ZONE).plusDays(1), type("GATE_ADULT"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long id = OrderApiTest.id(body);
        mockMvc.perform(post("/api/v1/orders/" + id + "/pay").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT total_entries FROM tickets WHERE order_id = ?", Integer.class, id))
                .isEqualTo(3);
        mockMvc.perform(get("/api/v1/tickets/me").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].orderId").value(id))
                .andExpect(jsonPath("$.content[0].status").value("ACTIVE"));
    }

    private long type(String code) {
        return jdbc.queryForObject("SELECT id FROM ticket_types WHERE code = ?", Long.class, code);
    }
}
