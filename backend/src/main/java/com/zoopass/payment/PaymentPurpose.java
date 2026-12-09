package com.zoopass.payment;

/** FULL: individual order; DEPOSIT / REMAINING: the two payments of a group order. */
public enum PaymentPurpose {
    FULL, DEPOSIT, REMAINING
}
