package com.zoopass.order;

import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.web.PageRequests;
import com.zoopass.order.dto.OrderRequests;
import com.zoopass.order.dto.OrderResponse;
import com.zoopass.order.group.GroupBookingService;
import com.zoopass.order.group.GroupPolicy;
import com.zoopass.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.math.BigDecimal;
import java.util.List;
import java.util.Set;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Orders and group bookings (all endpoints require login). */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "Orders", description = "Individual orders, group bookings, payment and cancellation")
public class OrderController {

    private static final Set<String> SORT_FIELDS = Set.of("createdAt", "visitDate", "totalAmount");
    private static final Sort NEWEST_FIRST = Sort.by(Sort.Order.desc("createdAt"));

    private final OrderService orderService;
    private final GroupBookingService groupBookingService;

    public OrderController(OrderService orderService, GroupBookingService groupBookingService) {
        this.orderService = orderService;
        this.groupBookingService = groupBookingService;
    }

    @Operation(summary = "Create an individual order (priced on the server; pay within the timeout)")
    @PreAuthorize("hasRole('CUSTOMER')")
    @PostMapping("/orders")
    @ResponseStatus(HttpStatus.CREATED)
    public OrderResponse create(@AuthenticationPrincipal CurrentUser user,
                                @Valid @RequestBody OrderRequests.CreateOrder request) {
        return orderService.createIndividual(request, user);
    }

    @Operation(summary = "Create a group booking (discounts from the group policy, guides, 30% deposit)")
    @PreAuthorize("hasRole('CUSTOMER')")
    @PostMapping("/group-bookings")
    @ResponseStatus(HttpStatus.CREATED)
    public OrderResponse createGroup(@AuthenticationPrincipal CurrentUser user,
                                     @Valid @RequestBody OrderRequests.CreateGroupBooking request) {
        return groupBookingService.create(request, user);
    }

    @Operation(summary = "Group categories with their discounts and deposit")
    @GetMapping("/group-policies")
    public List<PolicyResponse> policies() {
        return groupBookingService.activePolicies().stream().map(PolicyResponse::from).toList();
    }

    @Operation(summary = "My orders, newest first (optional status filter)")
    @GetMapping("/orders/me")
    public PageResponse<OrderResponse> mine(@AuthenticationPrincipal CurrentUser user,
                                            @RequestParam(required = false) OrderStatus status,
                                            @RequestParam(defaultValue = "0") int page,
                                            @RequestParam(defaultValue = "10") int size,
                                            @RequestParam(required = false) List<String> sort) {
        return orderService.mine(user, status, PageRequests.of(page, size, sort, SORT_FIELDS, NEWEST_FIRST));
    }

    @Operation(summary = "All orders with filters (staff)")
    @GetMapping("/orders")
    @PreAuthorize("hasAnyRole('STAFF','MANAGER','ADMIN')")
    public PageResponse<OrderResponse> search(OrderRequests.Search search,
                                              @RequestParam(defaultValue = "0") int page,
                                              @RequestParam(defaultValue = "20") int size,
                                              @RequestParam(required = false) List<String> sort) {
        return orderService.search(search, PageRequests.of(page, size, sort, SORT_FIELDS, NEWEST_FIRST));
    }

    @Operation(summary = "One order (owner or staff)")
    @GetMapping("/orders/{id}")
    public OrderResponse get(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        return orderService.get(id, user);
    }

    @Operation(summary = "Pay the next amount due (mock payment until the gateway is integrated; owner)")
    @PostMapping("/orders/{id}/pay")
    public OrderResponse pay(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        return orderService.pay(id, user);
    }

    @Operation(summary = "Cancel an order that is not fully paid (owner or staff)")
    @PostMapping("/orders/{id}/cancel")
    public OrderResponse cancel(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id,
                                @Valid @RequestBody(required = false) OrderRequests.Cancel request) {
        return orderService.cancel(id, user, request == null ? null : request.reason());
    }

    @Operation(summary = "Send a rejected group booking back for document review (owner)")
    @PostMapping("/orders/{id}/resubmit")
    public OrderResponse resubmit(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        return groupBookingService.resubmit(id, user);
    }

    public record PolicyResponse(String category, String name, int minGroupSize, BigDecimal visitorDiscountPercent,
                                 BigDecimal beneficiaryDiscountPercent, BigDecimal staffDiscountPercent,
                                 BigDecimal trainDiscountPercent, Short freeAdultPerStudents,
                                 boolean requiresVerification, BigDecimal depositPercent) {

        static PolicyResponse from(GroupPolicy policy) {
            return new PolicyResponse(policy.getGroupCategory().name(), policy.getName(), policy.getMinGroupSize(),
                    policy.getVisitorDiscountPercent(), policy.getBeneficiaryDiscountPercent(),
                    policy.getStaffDiscountPercent(), policy.getTrainDiscountPercent(),
                    policy.getFreeAdultPerStudents(), policy.isRequiresVerification(), policy.getDepositPercent());
        }
    }
}
