package com.zoopass.ticket;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zoopass.common.exception.BusinessRuleException;
import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.security.JwtService;
import com.zoopass.support.CapturingEmailService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestOrders;
import com.zoopass.support.TestUsers;
import com.zoopass.ticket.dto.TicketResponse;
import com.zoopass.user.Role;
import com.zoopass.user.User;
import com.zoopass.user.UserRepository;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** The issueTickets(orderId) hook used by the order state machine. */
@IntegrationTest
class TicketIssueTest {

    private static final ZoneId VIETNAM = ZoneId.of("Asia/Ho_Chi_Minh");

    @Autowired
    private TicketService ticketService;
    @Autowired
    private TicketRepository ticketRepository;
    @Autowired
    private CapturingEmailService mail;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private PlatformTransactionManager transactionManager;

    private TestOrders orders;
    private User owner;

    @BeforeEach
    void setUp() {
        orders = new TestOrders(jdbc);
        owner = new TestUsers(userRepository, passwordEncoder, jwtService).create(Role.CUSTOMER);
    }

    @Test
    void paidOrderGetsOneTicketForEveryoneItAdmits() {
        String email = TestUsers.uniqueEmail("buyer");
        long orderId = orders.order(owner.getId(), "PAID", email);
        orders.ticket(orderId, "GATE_ADULT", 2).ticket(orderId, "GATE_CHILD", 1).ticket(orderId, "GATE_INFANT", 1)
                .ticket(orderId, "TRAIN_ADULT", 2); // train rides do not add gate entries

        TicketResponse ticket = ticketService.issueTickets(orderId);

        assertThat(ticket.totalEntries()).isEqualTo(4);
        assertThat(ticket.remainingEntries()).isEqualTo(4);
        assertThat(ticket.maxPeoplePerScan()).isEqualTo(4);
        assertThat(ticket.status()).isEqualTo(TicketStatus.ACTIVE);
        assertThat(ticket.holderName()).isEqualTo(owner.getFullName());
        assertThat(ticket.validFrom()).isEqualTo(LocalDate.now().plusDays(3));
        assertThat(Duration.between(ticket.issuedAt(), ticket.expiresAt())).isEqualTo(Duration.ofDays(30));
        assertThat(ticketRepository.findById(ticket.id()).orElseThrow().getQrToken()).hasSize(22);

        // The QR is emailed (after commit) to the order's contact email
        assertThat(mail.to(email)).hasSize(1);
        CapturingEmailService.Sent sent = mail.to(email).get(0);
        assertThat(sent.attachments()).singleElement().satisfies(attachment -> {
            assertThat(attachment.contentType()).isEqualTo("image/png");
            assertThat(attachment.content()).startsWith((byte) 0x89, (byte) 'P', (byte) 'N', (byte) 'G');
        });
        assertThat(sent.body()).contains("Số lượt vào cổng: 4");
    }

    @Test
    void ticketForAFarVisitIsValidUntilTheEndOfTheVisitDay() {
        long orderId = orders.order(owner.getId(), "PAID", TestUsers.uniqueEmail("far"));
        orders.ticket(orderId, "GATE_ADULT", 1);
        // Booked today for the last bookable day: 30 days from now would end during the visit day
        LocalDate visit = LocalDate.now(VIETNAM).plusDays(30);
        jdbc.update("UPDATE orders SET visit_date = ? WHERE id = ?", visit, orderId);

        TicketResponse ticket = ticketService.issueTickets(orderId);

        assertThat(ticket.expiresAt()).isEqualTo(visit.plusDays(1).atStartOfDay(VIETNAM).toInstant());
        assertThat(ticket.validFrom()).isEqualTo(visit);
    }

    @Test
    void rolledBackIssueLeavesNoAuditRowAndSendsNoEmail() {
        String email = TestUsers.uniqueEmail("rollback");
        long orderId = orders.order(owner.getId(), "PAID", email);
        orders.ticket(orderId, "GATE_ADULT", 1);

        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            ticketService.issueTickets(orderId);
            status.setRollbackOnly(); // e.g. the order state machine fails after issuing
        });

        assertThat(ticketRepository.findFirstByOrderIdAndStatusNot(orderId, TicketStatus.REVOKED)).isEmpty();
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM audit_logs WHERE action = 'TICKET_ISSUED' AND new_value ->> 'orderId' = ?
                """, Integer.class, String.valueOf(orderId))).isZero();
        assertThat(mail.to(email)).isEmpty();
    }

    @Test
    void aFailingEmailDoesNotFailTheIssue() {
        long orderId = orders.order(owner.getId(), "PAID", "fail-" + TestUsers.uniqueEmail("down"));
        orders.ticket(orderId, "GATE_ADULT", 1);

        TicketResponse ticket = ticketService.issueTickets(orderId);

        assertThat(ticketRepository.findById(ticket.id())).isPresent();
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM audit_logs WHERE action = 'TICKET_ISSUED' AND entity_id = ?
                """, Integer.class, ticket.id())).isEqualTo(1);
    }

    @Test
    void issuingTwiceReturnsTheSameTicketWithoutASecondEmail() {
        String email = TestUsers.uniqueEmail("twice");
        long orderId = orders.order(owner.getId(), "CONFIRMED", email);
        orders.ticket(orderId, "GATE_ADULT", 1);

        TicketResponse first = ticketService.issueTickets(orderId);
        TicketResponse second = ticketService.issueTickets(orderId);

        assertThat(second.id()).isEqualTo(first.id());
        assertThat(mail.to(email)).hasSize(1);
    }

    @Test
    void ticketBooksAndCombosCountTheirEntries() {
        long orderId = orders.order(owner.getId(), "PAID", TestUsers.uniqueEmail("pass"));
        orders.ticket(orderId, "PASS_BOOK_ADULT", 1).combo(orderId, "COMBO_08", 3);

        assertThat(ticketService.issueTickets(orderId).totalEntries()).isEqualTo(10 + 3);
    }

    @Test
    void unpaidOrdersAndOrdersWithoutEntriesGetNoTicket() {
        long unpaid = orders.order(owner.getId(), "PENDING_PAYMENT", TestUsers.uniqueEmail("unpaid"));
        orders.ticket(unpaid, "GATE_ADULT", 1);
        assertThatThrownBy(() -> ticketService.issueTickets(unpaid)).isInstanceOf(BusinessRuleException.class);

        long trainOnly = orders.order(owner.getId(), "PAID", TestUsers.uniqueEmail("train"));
        orders.ticket(trainOnly, "TRAIN_ADULT", 2);
        assertThatThrownBy(() -> ticketService.issueTickets(trainOnly)).isInstanceOf(BusinessRuleException.class);

        assertThatThrownBy(() -> ticketService.issueTickets(999_999_999L))
                .isInstanceOf(ResourceNotFoundException.class);
    }
}
