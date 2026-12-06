package com.zoopass.payment;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PaymentRepository extends JpaRepository<Payment, Long> {

    /** Locks the payment so a VNPay IPN and the browser return cannot both settle it. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Payment p WHERE p.transactionRef = :ref")
    Optional<Payment> findByTransactionRefForUpdate(@Param("ref") String transactionRef);

    List<Payment> findByOrderIdOrderByCreatedAtDesc(Long orderId);

    /** Marks payment links that were never completed as CANCELLED (their VNPay link has long expired). */
    @Modifying
    @Query("""
            UPDATE Payment p SET p.status = com.zoopass.payment.PaymentStatus.CANCELLED
            WHERE p.status = com.zoopass.payment.PaymentStatus.PENDING AND p.createdAt < :cutoff""")
    int cancelPendingCreatedBefore(@Param("cutoff") Instant cutoff);
}
