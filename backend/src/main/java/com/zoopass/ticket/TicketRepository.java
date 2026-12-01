package com.zoopass.ticket;

import java.util.Collection;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

/** Data access for {@link Ticket}. */
public interface TicketRepository extends JpaRepository<Ticket, Long> {

    /** The ticket of an order that is still valid or used (one QR per transaction). */
    Optional<Ticket> findFirstByOrderIdAndStatusNot(Long orderId, TicketStatus status);

    Optional<Ticket> findByQrToken(String qrToken);

    Page<Ticket> findByOrderIdIn(Collection<Long> orderIds, Pageable pageable);

    Page<Ticket> findByOrderIdInAndStatus(Collection<Long> orderIds, TicketStatus status, Pageable pageable);
}
