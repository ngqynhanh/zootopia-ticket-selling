package com.zoopass.ticket;

import jakarta.persistence.LockModeType;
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

    Page<Ticket> findByOrderIdIn(Collection<Long> orderIds, Pageable pageable);

    Page<Ticket> findByOrderIdInAndStatus(Collection<Long> orderIds, TicketStatus status, Pageable pageable);
}
