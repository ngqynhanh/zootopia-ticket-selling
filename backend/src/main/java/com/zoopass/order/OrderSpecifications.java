package com.zoopass.order;

import static com.zoopass.common.web.SpecificationUtils.containsPattern;
import static com.zoopass.common.web.SpecificationUtils.hasText;

import com.zoopass.order.dto.OrderRequests;
import jakarta.persistence.criteria.Predicate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.data.jpa.domain.Specification;

/** Filters of the staff order list. */
final class OrderSpecifications {

    private OrderSpecifications() {
    }

    static Specification<Order> matching(OrderRequests.Search search) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (hasText(search.q())) {
                String pattern = containsPattern(search.q());
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("orderCode")), pattern, '\\'),
                        cb.like(cb.lower(root.get("contactEmail")), pattern, '\\')));
            }
            if (search.status() != null) {
                predicates.add(cb.equal(root.get("status"), search.status()));
            }
            if (search.type() != null) {
                predicates.add(cb.equal(root.get("orderType"), search.type()));
            }
            if (search.visitFrom() != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("visitDate"), search.visitFrom()));
            }
            if (search.visitTo() != null) {
                predicates.add(cb.lessThanOrEqualTo(root.get("visitDate"), search.visitTo()));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }
}
