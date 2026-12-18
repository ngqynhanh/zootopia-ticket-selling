package com.zoopass.ticket;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Data access for {@link Ticket}. */
public interface TicketRepository extends JpaRepository<Ticket, Long> {

    /** The ticket of an order that is still valid or used (one QR per transaction). */
    Optional<Ticket> findFirstByOrderIdAndStatusNot(Long orderId, TicketStatus status);

    Optional<Ticket> findByQrToken(String qrToken);

    /** Locks the ticket row so two gates scanning the same QR at once cannot both spend its last entries. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM Ticket t WHERE t.qrToken = :qrToken")
    Optional<Ticket> findByQrTokenForUpdate(@Param("qrToken") String qrToken);

    /**
     * The QR of an order, found by its order code (case ignored): for the gate, when the visitor reads the
     * code out instead of showing the QR. Revoked tickets are skipped.
     */
    @Query(value = """
            SELECT t.* FROM tickets t JOIN orders o ON o.id = t.order_id
            WHERE upper(o.order_code) = upper(:orderCode) AND t.status <> 'REVOKED'
            ORDER BY t.id DESC LIMIT 1""", nativeQuery = true)
    Optional<Ticket> findByOrderCode(@Param("orderCode") String orderCode);

    /** Same as {@link #findByOrderCode}, locking the ticket row like {@link #findByQrTokenForUpdate}. */
    @Query(value = """
            SELECT t.* FROM tickets t JOIN orders o ON o.id = t.order_id
            WHERE upper(o.order_code) = upper(:orderCode) AND t.status <> 'REVOKED'
            ORDER BY t.id DESC LIMIT 1 FOR UPDATE OF t""", nativeQuery = true)
    Optional<Ticket> findByOrderCodeForUpdate(@Param("orderCode") String orderCode);

    /** Locks the ticket row until the transaction ends (serializes e-mail re-sending). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM Ticket t WHERE t.id = :id")
    Optional<Ticket> findByIdForUpdate(@Param("id") Long id);

    /** How many times the e-ticket e-mail was re-sent since {@code since} (from the audit log). */
    @Query(value = """
            SELECT count(*) FROM audit_logs
            WHERE action = 'TICKET_EMAIL_RESENT' AND entity_type = 'TICKET' AND entity_id = :ticketId
              AND created_at > :since""", nativeQuery = true)
    long countEmailResendsSince(@Param("ticketId") Long ticketId, @Param("since") Instant since);

    Page<Ticket> findByOrderIdIn(Collection<Long> orderIds, Pageable pageable);

    Page<Ticket> findByOrderIdInAndStatus(Collection<Long> orderIds, TicketStatus status, Pageable pageable);

    /** ACTIVE tickets that have not reached their expiry yet. */
    @Query("""
            SELECT t FROM Ticket t WHERE t.orderId IN :orderIds
              AND t.status = com.zoopass.ticket.TicketStatus.ACTIVE AND t.expiresAt > :now""")
    Page<Ticket> findUsable(@Param("orderIds") Collection<Long> orderIds, @Param("now") Instant now,
                            Pageable pageable);

    /** EXPIRED tickets plus ACTIVE ones past their expiry that no job has updated yet. */
    @Query("""
            SELECT t FROM Ticket t WHERE t.orderId IN :orderIds
              AND (t.status = com.zoopass.ticket.TicketStatus.EXPIRED
                   OR (t.status = com.zoopass.ticket.TicketStatus.ACTIVE AND t.expiresAt <= :now))""")
    Page<Ticket> findExpired(@Param("orderIds") Collection<Long> orderIds, @Param("now") Instant now,
                             Pageable pageable);
}
