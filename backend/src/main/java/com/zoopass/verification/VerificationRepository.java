package com.zoopass.verification;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Data access for {@link Verification}. */
public interface VerificationRepository extends JpaRepository<Verification, Long>,
        JpaSpecificationExecutor<Verification> {

    List<Verification> findByGroupBookingIdOrderByCreatedAtAsc(Long groupBookingId);

    long countByGroupBookingIdAndStatusNot(Long groupBookingId, VerificationStatus status);

    /** Loads a document with a row lock (SELECT ... FOR UPDATE) for the review decision. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT v FROM Verification v WHERE v.id = :id")
    Optional<Verification> findByIdForUpdate(@Param("id") Long id);
}
