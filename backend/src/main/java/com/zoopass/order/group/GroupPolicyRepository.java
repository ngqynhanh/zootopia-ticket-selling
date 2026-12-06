package com.zoopass.order.group;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GroupPolicyRepository extends JpaRepository<GroupPolicy, Long> {

    Optional<GroupPolicy> findByGroupCategoryAndActiveTrue(GroupCategory groupCategory);

    List<GroupPolicy> findByActiveTrueOrderByIdAsc();
}
