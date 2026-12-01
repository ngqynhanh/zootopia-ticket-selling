package com.zoopass.verification;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

/** Data access for {@link Verification}. */
public interface VerificationRepository extends JpaRepository<Verification, Long>,
        JpaSpecificationExecutor<Verification> {

    List<Verification> findByGroupBookingIdOrderByCreatedAtAsc(Long groupBookingId);

    long countByGroupBookingIdAndStatusNot(Long groupBookingId, VerificationStatus status);
}
