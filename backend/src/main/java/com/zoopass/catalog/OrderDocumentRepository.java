package com.zoopass.catalog;

import com.zoopass.common.entity.OrderDocument;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface OrderDocumentRepository extends JpaRepository<OrderDocument, Long> {
    boolean existsByOrderId(Long orderId);
    List<OrderDocument> findByOrderId(Long orderId);
}
