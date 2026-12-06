package com.zoopass.order;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/** Every minute, expires individual orders that were not paid before their payment deadline. */
@Configuration
@EnableScheduling
public class OrderExpiryJob {

    private final OrderService orderService;

    public OrderExpiryJob(OrderService orderService) {
        this.orderService = orderService;
    }

    @Scheduled(fixedDelayString = "${app.orders.expiry-check-ms:60000}", initialDelayString = "${app.orders.expiry-check-ms:60000}")
    public void expireUnpaidOrders() {
        orderService.expireOverdue();
    }
}
