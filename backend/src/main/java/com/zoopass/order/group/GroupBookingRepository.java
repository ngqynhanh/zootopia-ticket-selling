package com.zoopass.order.group;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface GroupBookingRepository extends JpaRepository<GroupBooking, Long> {

    @Query("SELECT gb FROM GroupBooking gb JOIN FETCH gb.policy WHERE gb.order.id = :orderId")
    Optional<GroupBooking> findByOrderId(@Param("orderId") Long orderId);

    @Query("SELECT gb FROM GroupBooking gb JOIN FETCH gb.policy WHERE gb.order.id IN :orderIds")
    List<GroupBooking> findByOrderIdIn(@Param("orderIds") Collection<Long> orderIds);

    /** Proof documents of the booking still waiting for staff (table owned by the verification module). */
    @Query(value = "SELECT count(*) FROM verifications WHERE group_booking_id = :id AND status = 'PENDING'",
            nativeQuery = true)
    long countPendingDocuments(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT gb FROM GroupBooking gb JOIN FETCH gb.order WHERE gb.id = :id")
    Optional<GroupBooking> findByIdForUpdate(@Param("id") Long id);
}
