package com.zoopass.payment;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * One payment attempt of an order (table {@code payments}). The order is referenced by id only: the order
 * entities belong to the orders module.
 */
@Entity
@Table(name = "payments")
public class Payment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "order_id", nullable = false, updatable = false)
    private Long orderId;

    @Column(nullable = false, precision = 12, scale = 2, updatable = false)
    private BigDecimal amount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15, updatable = false)
    private PaymentMethod method;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15, updatable = false)
    private PaymentPurpose purpose;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private PaymentStatus status = PaymentStatus.PENDING;

    /** Our reference sent to the gateway (vnp_TxnRef); unique. */
    @Column(name = "transaction_ref", nullable = false, unique = true, length = 64, updatable = false)
    private String transactionRef;

    /** The gateway's own transaction number (vnp_TransactionNo). */
    @Column(name = "gateway_txn_no", length = 64)
    private String gatewayTxnNo;

    /** The gateway's answer as received, signature removed. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "gateway_response", columnDefinition = "jsonb")
    private Map<String, String> gatewayResponse;

    @Column(name = "paid_at")
    private Instant paidAt;

    @Column(name = "received_by")
    private Long receivedBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Payment() {
        // for JPA
    }

    public Payment(Long orderId, BigDecimal amount, PaymentMethod method, PaymentPurpose purpose,
                   String transactionRef) {
        this.orderId = orderId;
        this.amount = amount;
        this.method = method;
        this.purpose = purpose;
        this.transactionRef = transactionRef;
    }

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
        updatedAt = createdAt;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    public void succeed(String gatewayTxnNo, Map<String, String> response, Instant paidAt) {
        this.status = PaymentStatus.SUCCESS;
        this.gatewayTxnNo = gatewayTxnNo;
        this.gatewayResponse = response;
        this.paidAt = paidAt;
    }

    /** Cash taken at the counter: settled at once and signed by the staff member who received it. */
    public void receiveCash(Long staffId, Instant paidAt) {
        this.status = PaymentStatus.SUCCESS;
        this.receivedBy = staffId;
        this.paidAt = paidAt;
    }

    /** @param status FAILED, or CANCELLED when the customer cancelled on the gateway page */
    public void fail(PaymentStatus status, String gatewayTxnNo, Map<String, String> response) {
        this.status = status;
        this.gatewayTxnNo = gatewayTxnNo;
        this.gatewayResponse = response;
    }

    public Long getId() {
        return id;
    }

    public Long getOrderId() {
        return orderId;
    }

    public BigDecimal getAmount() {
        return amount;
    }

    public PaymentMethod getMethod() {
        return method;
    }

    public PaymentPurpose getPurpose() {
        return purpose;
    }

    public PaymentStatus getStatus() {
        return status;
    }

    public String getTransactionRef() {
        return transactionRef;
    }

    public String getGatewayTxnNo() {
        return gatewayTxnNo;
    }

    public Instant getPaidAt() {
        return paidAt;
    }

    public Long getReceivedBy() {
        return receivedBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
