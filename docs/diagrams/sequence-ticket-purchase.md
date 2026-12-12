# ZooPass – Sequence diagram: buying a ticket online (VNPay)

Follows the real code path: `CheckoutPage` → `POST /orders` → `POST /orders/{id}/payments/vnpay` →
VNPay → `GET /payments/vnpay/ipn` and `/return` → `PaymentSucceededEvent` → `OrderPaymentListener`
→ `OrderStatusChangedEvent` → `OrderTicketListener`, then `PaymentReceiptMailer` after commit.

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    box Client
        participant FE as React SPA
    end
    box Spring Boot API
        participant OA as Order & Ticket API<br/>(OrderService, TicketService)
        participant PA as Payment API<br/>(VnPayService)
        participant EV as Event listeners<br/>(Order / Ticket / Mail)
    end
    participant DB as PostgreSQL
    participant VNP as VNPay Sandbox
    participant SMTP as Email server

    C->>FE: Choose tickets/combos, visit date, Checkout
    FE->>OA: POST /api/v1/orders (Bearer JWT)
    OA->>DB: Read ticket_types / combos prices
    OA->>OA: Validate + price with ListPricing (Strategy)
    OA->>DB: INSERT orders (PENDING_PAYMENT, payment_deadline) + order_items
    OA-->>FE: 201 order (orderCode, totalAmount)
    FE->>FE: clearCart()

    C->>FE: Click "Pay with VNPay"
    FE->>PA: POST /api/v1/orders/{id}/payments/vnpay
    PA->>DB: Check owner, deadline, amount due
    PA->>DB: INSERT payments (PENDING, txnRef)
    PA->>PA: Sign URL with HMAC-SHA512
    PA-->>FE: paymentUrl
    FE->>VNP: Redirect browser to paymentUrl
    C->>VNP: Enter sandbox card, confirm

    par Server-to-server
        VNP->>PA: GET /payments/vnpay/ipn?...&vnp_SecureHash
    and Browser return
        VNP->>PA: GET /payments/vnpay/return?... (302 from VNPay)
    end
    PA->>PA: Verify signature and amount
    alt Payment success (responseCode 00)
        PA->>DB: UPDATE payments SET status=SUCCESS WHERE status=PENDING
        Note over PA,DB: Whichever callback comes second finds the payment<br/>no longer PENDING and gets RspCode=02 (no double charge)
        PA->>EV: publish PaymentSucceededEvent
        EV->>DB: Lock order, add paid_amount, status → PAID
        EV->>EV: publish OrderStatusChangedEvent (PAID)
        EV->>DB: INSERT tickets (qr_token, total_entries)
        PA-->>VNP: IPN reply RspCode=00
        Note over EV,SMTP: After commit
        EV->>SMTP: Send payment receipt email
    else Failed / cancelled
        PA->>DB: UPDATE payments SET status=FAILED/CANCELLED
        PA-->>VNP: IPN reply RspCode=00
    end
    PA-->>FE: 302 /payment/result?status=SUCCESS|FAILED&orderId=
    FE->>OA: GET /api/v1/tickets/me
    OA-->>FE: Tickets with QR
    FE-->>C: Show order result and QR e-tickets
```
