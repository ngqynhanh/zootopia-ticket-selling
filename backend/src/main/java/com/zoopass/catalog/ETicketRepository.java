package com.zoopass.catalog;

import com.zoopass.common.entity.ETicket;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

import java.util.Optional;

public interface ETicketRepository extends JpaRepository<ETicket, Long> {
    Optional<ETicket> findByOrderId(Long orderId);
    boolean existsByOrderId(Long orderId);

    // row lock so two simultaneous scans can't both spend the last entry
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ETicket> findByToken(String token);
}
