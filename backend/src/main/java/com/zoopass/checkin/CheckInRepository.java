package com.zoopass.checkin;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface CheckInRepository extends JpaRepository<CheckIn, Long>, JpaSpecificationExecutor<CheckIn> {

    List<CheckIn> findByTicketIdOrderByScannedAtDesc(Long ticketId);
}
