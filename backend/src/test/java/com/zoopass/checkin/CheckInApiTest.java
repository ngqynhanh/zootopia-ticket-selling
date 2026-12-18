package com.zoopass.checkin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zoopass.security.JwtService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestOrders;
import com.zoopass.support.TestUsers;
import com.zoopass.ticket.QrCodeService;
import com.zoopass.ticket.TicketRepository;
import com.zoopass.ticket.TicketService;
import com.zoopass.user.Role;
import com.zoopass.user.User;
import com.zoopass.user.UserRepository;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Gate check-in: lookup, scanning 1-4 people, refusals, access rules and the scan log. */
@IntegrationTest
class CheckInApiTest {

    private static final LocalDate TODAY_VN = LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));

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
    private TicketService ticketService;
    @Autowired
    private TicketRepository ticketRepository;

    private TestUsers users;
    private TestOrders orders;
    private User owner;
    private User staff;
    private String ownerBearer;
    private String staffBearer;
    private long orderId;
    private long ticketId;
    private String qr;

    @BeforeEach
    void setUp() {
        users = new TestUsers(userRepository, passwordEncoder, jwtService);
        orders = new TestOrders(jdbc);
        owner = users.create(Role.CUSTOMER);
        staff = users.create(Role.STAFF);
        ownerBearer = users.bearer(owner);
        staffBearer = users.bearer(staff);
        orderId = orders.order(owner.getId(), "PAID", TestUsers.uniqueEmail("gate"));
        orders.ticket(orderId, "GATE_ADULT", 2).ticket(orderId, "GATE_CHILD", 1);
        ticketId = ticketService.issueTickets(orderId).id();
        qr = QrCodeService.contentFor(ticketRepository.findById(ticketId).orElseThrow().getQrToken());
        // The order is for a visit in 3 days; move it to today so the ticket can be used now.
        jdbc.update("UPDATE tickets SET valid_from = ? WHERE id = ?", TODAY_VN, ticketId);
    }

    @Test
    void groupEntersInTwoScansUntilTheTicketIsUsed() throws Exception {
        mockMvc.perform(lookup(qr, staffBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ticketId").value(ticketId))
                .andExpect(jsonPath("$.holderName").value(owner.getFullName()))
                .andExpect(jsonPath("$.remainingEntries").value(3))
                .andExpect(jsonPath("$.canEnter").value(true))
                .andExpect(jsonPath("$.reason").doesNotExist());

        scan(qr, 2, "NBK_MAIN", staffBearer)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.checkIn.peopleCount").value(2))
                .andExpect(jsonPath("$.checkIn.gate").value("NBK_MAIN"))
                .andExpect(jsonPath("$.checkIn.gateLabel").value("Cổng chính Nguyễn Bỉnh Khiêm"))
                .andExpect(jsonPath("$.checkIn.staffId").value(staff.getId()))
                .andExpect(jsonPath("$.ticket.remainingEntries").value(1))
                .andExpect(jsonPath("$.ticket.status").value("ACTIVE"));

        // Only one entry left: two people cannot enter
        scan(qr, 2, "NTMK", staffBearer)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value("Vé chỉ còn 1 lượt vào"));

        // The bare token (typed by hand) works too
        String token = qr.substring(QrCodeService.PREFIX.length());
        scan(token, 1, "NTMK", staffBearer)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.ticket.remainingEntries").value(0))
                .andExpect(jsonPath("$.ticket.status").value("USED"))
                .andExpect(jsonPath("$.ticket.canEnter").value(false));

        scan(qr, 1, "NTMK", staffBearer)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value("Vé đã dùng hết lượt vào"));
        mockMvc.perform(lookup(qr, staffBearer))
                .andExpect(jsonPath("$.canEnter").value(false))
                .andExpect(jsonPath("$.reason").value("Vé đã dùng hết lượt vào"));

        // The owner sees the scans of their ticket, newest first
        mockMvc.perform(get("/api/v1/tickets/" + ticketId + "/check-ins").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].gate").value("NTMK"))
                .andExpect(jsonPath("$[1].gate").value("NBK_MAIN"));

        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM audit_logs WHERE action = 'TICKET_CHECKED_IN' AND entity_id = ?
                """, Integer.class, ticketId)).isEqualTo(2);
    }

    @Test
    void ticketsThatCannotBeUsedAreRefused() throws Exception {
        jdbc.update("UPDATE tickets SET valid_from = ? WHERE id = ?", TODAY_VN.plusDays(2), ticketId);
        mockMvc.perform(lookup(qr, staffBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.canEnter").value(false))
                .andExpect(jsonPath("$.reason", containsString("Vé chỉ dùng được từ ngày")));
        scan(qr, 1, "NBK_MAIN", staffBearer).andExpect(status().isUnprocessableEntity());
        jdbc.update("UPDATE tickets SET valid_from = ? WHERE id = ?", TODAY_VN, ticketId);

        orders.setStatus(orderId, "PENDING_PAYMENT"); // e.g. a refund put the order back
        scan(qr, 1, "NBK_MAIN", staffBearer)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message", containsString("không còn hiệu lực")));
        orders.setStatus(orderId, "PAID");

        jdbc.update("UPDATE tickets SET issued_at = now() - interval '31 days', expires_at = now() - interval '1 day' WHERE id = ?", ticketId);
        scan(qr, 1, "NBK_MAIN", staffBearer)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value("Vé đã hết hạn"));

        jdbc.update("UPDATE tickets SET status = 'REVOKED' WHERE id = ?", ticketId);
        scan(qr, 1, "NBK_MAIN", staffBearer)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value("Vé đã bị huỷ"));

        assertThat(jdbc.queryForObject("SELECT count(*) FROM check_ins WHERE ticket_id = ?", Integer.class, ticketId))
                .isZero();
    }

    @Test
    void badScansAreRejected() throws Exception {
        scan(qr, 5, "NBK_MAIN", staffBearer)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("people"));
        scan(qr, 0, "NBK_MAIN", staffBearer).andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/v1/check-ins").header(HttpHeaders.AUTHORIZATION, staffBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + qr + "\",\"people\":1}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("gate"));
        scan(qr, 1, "GATE_Z", staffBearer).andExpect(status().isBadRequest());
        scan("ZOOPASS:not-a-real-token", 1, "NBK_MAIN", staffBearer)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Không tìm thấy vé ZooPass với mã QR hoặc mã đơn này"));
    }

    @Test
    void aGroupThatStillOwesItsBalanceCannotEnter() throws Exception {
        // Deposit paid online, 630.000 đ still to pay in cash at the counter
        jdbc.update("""
                UPDATE orders SET order_type = 'GROUP', status = 'CONFIRMED', subtotal = 900000,
                    total_amount = 900000, paid_amount = 270000
                WHERE id = ?""", orderId);

        mockMvc.perform(lookup(qr, staffBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.canEnter").value(false))
                .andExpect(jsonPath("$.reason").value(containsString("630.000 đ")));
        scan(qr, 1, "NBK_MAIN", staffBearer)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value(containsString("Thu tiền còn lại")));

        // Once the cash is collected the group goes in
        jdbc.update("UPDATE orders SET status = 'PAID', paid_amount = total_amount WHERE id = ?", orderId);
        scan(qr, 1, "NBK_MAIN", staffBearer).andExpect(status().isCreated());
    }

    @Test
    void theOrderCodeWorksWhenTheQrCannotBeScanned() throws Exception {
        String orderCode = jdbc.queryForObject("SELECT order_code FROM orders WHERE id = ?", String.class, orderId);

        // Typed by hand, in any case
        mockMvc.perform(lookup(orderCode.toLowerCase(), staffBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ticketId").value(ticketId))
                .andExpect(jsonPath("$.remainingEntries").value(3));
        scan(" " + orderCode + " ", 2, "NBK_MAIN", staffBearer)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.ticket.remainingEntries").value(1));

        // Same rules as the QR: the entries left are shared
        scan(orderCode, 2, "NBK_MAIN", staffBearer)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value("Vé chỉ còn 1 lượt vào"));

        // A revoked ticket is not found by its order code
        jdbc.update("UPDATE tickets SET status = 'REVOKED' WHERE id = ?", ticketId);
        mockMvc.perform(lookup(orderCode, staffBearer)).andExpect(status().isNotFound());
    }

    @Test
    void onlyStaffScanAndOnlyTheOwnerOrStaffSeeTheHistory() throws Exception {
        scan(qr, 1, "NBK_MAIN", ownerBearer).andExpect(status().isForbidden());
        mockMvc.perform(lookup(qr, ownerBearer)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/check-ins").header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isForbidden());
        scan(qr, 1, "NBK_MAIN", null).andExpect(status().isUnauthorized());

        String strangerBearer = users.bearer(Role.CUSTOMER);
        mockMvc.perform(get("/api/v1/tickets/" + ticketId + "/check-ins")
                        .header(HttpHeaders.AUTHORIZATION, strangerBearer))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/tickets/" + ticketId + "/check-ins").header(HttpHeaders.AUTHORIZATION, staffBearer))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/check-ins/gates").header(HttpHeaders.AUTHORIZATION, staffBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[2].label").value("Cổng Nguyễn Thị Minh Khai"));
    }

    @Test
    void staffSearchTheScanLog() throws Exception {
        scan(qr, 1, "NBK_MAIN", staffBearer).andExpect(status().isCreated());
        scan(qr, 2, "NBK_SIDE", staffBearer).andExpect(status().isCreated());

        mockMvc.perform(get("/api/v1/check-ins").header(HttpHeaders.AUTHORIZATION, staffBearer)
                        .param("ticketId", String.valueOf(ticketId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[0].gate").value("NBK_SIDE"));

        mockMvc.perform(get("/api/v1/check-ins").header(HttpHeaders.AUTHORIZATION, staffBearer)
                        .param("ticketId", String.valueOf(ticketId)).param("gate", "NBK_MAIN")
                        .param("staffId", String.valueOf(staff.getId()))
                        .param("from", TODAY_VN.toString()).param("to", TODAY_VN.toString()))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].peopleCount").value(1));

        mockMvc.perform(get("/api/v1/check-ins").header(HttpHeaders.AUTHORIZATION, staffBearer)
                        .param("ticketId", String.valueOf(ticketId)).param("from", TODAY_VN.plusDays(1).toString()))
                .andExpect(jsonPath("$.totalElements").value(0));

        mockMvc.perform(get("/api/v1/check-ins").header(HttpHeaders.AUTHORIZATION, staffBearer)
                        .param("from", TODAY_VN.toString()).param("to", TODAY_VN.minusDays(1).toString()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("from"));
    }

    private org.springframework.test.web.servlet.RequestBuilder lookup(String code, String bearer) {
        return post("/api/v1/check-ins/lookup").header(HttpHeaders.AUTHORIZATION, bearer)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"" + code + "\"}");
    }

    private ResultActions scan(String code, int people, String gate, String bearer) throws Exception {
        var request = post("/api/v1/check-ins").contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"" + code + "\",\"people\":" + people + ",\"gate\":\"" + gate + "\"}");
        if (bearer != null) {
            request.header(HttpHeaders.AUTHORIZATION, bearer);
        }
        return mockMvc.perform(request);
    }
}
