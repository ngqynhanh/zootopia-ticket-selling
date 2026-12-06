package com.zoopass.payment;

import com.zoopass.common.exception.ApiException;
import com.zoopass.common.exception.ErrorCode;
import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.payment.dto.PaymentResponse;
import com.zoopass.security.CurrentUser;
import com.zoopass.user.Role;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Payment history of an order, for its owner and for staff. */
@Service
public class PaymentQueryService {

    private final PaymentRepository payments;
    private final PaymentOrders orders;

    public PaymentQueryService(PaymentRepository payments, PaymentOrders orders) {
        this.payments = payments;
        this.orders = orders;
    }

    @Transactional(readOnly = true)
    public List<PaymentResponse> ofOrder(CurrentUser user, Long orderId) {
        PaymentOrders.OrderToPay order = orders.find(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("đơn hàng", orderId));
        if (!user.hasAnyRole(Role.STAFF, Role.MANAGER, Role.ADMIN) && !order.ownerId().equals(user.id())) {
            throw new ApiException(ErrorCode.FORBIDDEN, "Bạn không có quyền xem đơn này");
        }
        return payments.findByOrderIdOrderByCreatedAtDesc(orderId).stream().map(PaymentResponse::from).toList();
    }
}
