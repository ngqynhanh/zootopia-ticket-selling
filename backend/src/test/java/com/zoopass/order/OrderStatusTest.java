package com.zoopass.order;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** The state machine's transition table. */
class OrderStatusTest {

    @Test
    void individualOrdersArePaidOrDropped() {
        assertThat(OrderStatus.PENDING_PAYMENT.next())
                .containsExactlyInAnyOrder(OrderStatus.PAID, OrderStatus.CANCELLED, OrderStatus.EXPIRED);
        assertThat(OrderStatus.PAID.next()).containsExactly(OrderStatus.COMPLETED);
    }

    @Test
    void groupsAreVerifiedThenPayADepositThenTheBalance() {
        assertThat(OrderStatus.PENDING_VERIFICATION.canMoveTo(OrderStatus.APPROVED)).isTrue();
        assertThat(OrderStatus.PENDING_VERIFICATION.canMoveTo(OrderStatus.CONFIRMED)).isFalse();
        assertThat(OrderStatus.REJECTED.canMoveTo(OrderStatus.PENDING_VERIFICATION)).isTrue();
        assertThat(OrderStatus.APPROVED.canMoveTo(OrderStatus.CONFIRMED)).isTrue();
        assertThat(OrderStatus.AWAITING_DEPOSIT.canMoveTo(OrderStatus.CONFIRMED)).isTrue();
        assertThat(OrderStatus.CONFIRMED.canMoveTo(OrderStatus.PAID)).isTrue();
    }

    @Test
    void finalStatesGoNowhere() {
        for (OrderStatus done : new OrderStatus[] {OrderStatus.COMPLETED, OrderStatus.CANCELLED, OrderStatus.EXPIRED}) {
            assertThat(done.next()).isEmpty();
        }
        assertThat(OrderStatus.PAID.canMoveTo(OrderStatus.CANCELLED)).isFalse();
    }
}
