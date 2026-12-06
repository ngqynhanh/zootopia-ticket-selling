package com.zoopass.ticket;

import java.time.Instant;
import java.util.Collection;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Data access for {@link Ticket}. */
public interface TicketRepository extends JpaRepository<Ticket, Long> {

    /** The ticket of an order that is still valid or used (one QR per transaction). */
    Optional<Ticket> findFirstByOrderIdAndStatusNot(Long orderId, TicketStatus status);

    Optional<Ticket> findByQrToken(String qrToken);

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
