# ZooPass API

Base URL: `/api/v1` · JSON only. The full, always-current reference is generated from the code:
Swagger UI at `/swagger-ui.html`, OpenAPI JSON at `/api-docs`.

## Authentication

1. `POST /auth/login` returns two things:
   - an **access token** (JWT, 15 min) in the body;
   - a **refresh token** in the HttpOnly cookie `zoopass_refresh`, sent only to `/api/v1/auth`.
2. Send the access token with every request: `Authorization: Bearer <accessToken>`.
3. When a request returns 401, call `POST /auth/refresh` with the cookie (`credentials: 'include'`). It returns a new access token and replaces the cookie. Each refresh token works only once, and replaying an old one logs the user out everywhere.
4. `POST /auth/logout` revokes the refresh token and clears the cookie.

Roles: `CUSTOMER`, `STAFF`, `MANAGER`, `ADMIN`. Guests are unauthenticated requests.

## Lists: paging, sorting, filters

| Parameter | Meaning |
|---|---|
| `page` | Zero-based page index (default 0) |
| `size` | Page size, 1–100 (the UI offers 10/20/50/100) |
| `sort` | `field:dir` pairs, e.g. `sort=price:desc,name:asc`; only whitelisted fields |

Every list returns:

```json
{ "content": [...], "page": 1, "size": 20, "totalElements": 156, "totalPages": 8, "from": 21, "to": 40 }
```

`from` and `to` are for the "Showing 21–40 of 156 results" line.

## Endpoints

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/auth/email-available?email=` | Public | Registration step 1: is the email free? |
| POST | `/auth/register` | Public | Create a customer account; sends the verification email |
| POST | `/auth/verify-email` | Public | `{token}` from the email |
| POST | `/auth/resend-verification` | Public | `{email}`; always 202 |
| POST | `/auth/login` | Public | `{email, password}` → access token + cookie |
| POST | `/auth/refresh` | Cookie | New access token, rotated cookie |
| POST | `/auth/logout` | Cookie | 204, cookie cleared |
| POST | `/auth/forgot-password` | Public | `{email}`; always 202 |
| POST | `/auth/reset-password` | Public | `{token, newPassword}` |
| GET / PUT | `/users/me` | Logged in | Own profile |
| PUT | `/users/me/password` | Logged in | `{currentPassword, newPassword}` → 204. Other devices are logged out; this one gets a new refresh cookie |
| GET | `/users?q=&role=&active=&emailVerified=&createdFrom=&createdTo=` | Admin | Search users |
| GET / PUT | `/users/{id}` | Admin | Read / edit a profile |
| POST | `/users` | Admin | Create a user with any role |
| PATCH | `/users/{id}/role` | Admin | `{role}` (not on yourself) |
| PATCH | `/users/{id}/status` | Admin | `{active}`: deactivate / reactivate |
| GET | `/audit-logs?actorId=&action=&entityType=&entityId=&from=&to=` | Admin | Audit trail |
| GET | `/ticket-types?q=&category=&active=&minPrice=&maxPrice=&heightCm=` | Public | Search ticket types (guests: active only) |
| GET | `/ticket-types/{id}` | Public | One ticket type |
| POST / PUT | `/ticket-types`, `/ticket-types/{id}` | Manager, Admin | Create / update |
| DELETE | `/ticket-types/{id}` | Manager, Admin | Soft delete |
| PATCH | `/ticket-types/{id}/restore` | Manager, Admin | Undo soft delete |
| GET | `/combos?q=&active=&minPrice=&maxPrice=&maxDuration=&groupSize=&age=` | Public | Search combos |
| GET, POST, PUT, DELETE, PATCH restore | `/combos…` | As ticket types | Combo CRUD |
| GET | `/settings/public` | Public | Opening hours, sales cut-off, group size, deposit % |
| GET | `/faqs?q=&category=&page=&size=` | Public | Published FAQs; `q` is a full-text search (see [FAQ search](#faq-search)) |
| POST | `/group-bookings/{id}/documents` | Booking owner | Multipart `file` (JPG/PNG/WEBP/PDF ≤ 5 MB, checked by content) + `documentType`; only before the order is decided; max 10 per booking |
| GET | `/group-bookings/{id}/documents` | Owner, Staff+ | Documents of a booking |
| GET | `/verifications/{id}` | Owner, Staff+ | Document details |
| GET | `/verifications/{id}/file` | Owner, Staff+ | The file itself (inline, `Cache-Control: no-store`) |
| DELETE | `/verifications/{id}` | Uploader | Only while still pending |
| GET | `/verifications?status=&documentType=&groupBookingId=&uploadedBy=&from=&to=` | Staff, Manager, Admin | Review queue (default: pending, oldest first) with organization name |
| PATCH | `/verifications/{id}/review` | Staff, Manager, Admin | `{approved, note}`; note required to reject; not on your own upload; only while the order is `PENDING_VERIFICATION` (else 422) |

## FAQ search

`GET /api/v1/faqs` is public and returns published FAQs in the usual page shape (`content`, `page`, `size`,
`totalElements`, `totalPages`, `from`, `to`).

| Parameter | Meaning |
|---|---|
| `q` | Words to find in the question or the answer, at most 100 characters. Every word must match; case and extra spaces are ignored. Best matches come first. |
| `category` | `TICKET`, `SERVICE`, `GROUP`, `RULE`, `DIRECTION` or `OTHER` |
| `page`, `size` | As in every list (size 1–100). Sorting is fixed: by relevance with `q`, else by category and display order. |

How it works: `faqs.search_vector` is a `tsvector` column that PostgreSQL generates from the question and the answer
(`simple` configuration, because PostgreSQL has no Vietnamese stemmer), with a GIN index. The query uses
`search_vector @@ plainto_tsquery('simple', :q)` and orders by `ts_rank`. `plainto_tsquery` takes plain words, so
user input never needs escaping, and `:q` is a bound parameter.

```http
GET /api/v1/faqs?q=đặt cọc
```

```json
{
  "content": [
    { "id": 8, "category": "GROUP", "question": "Đoàn đặt cọc bao nhiêu?",
      "answer": "Đặt cọc 30% online; phần còn lại thanh toán tiền mặt tại quầy vào ngày tham quan." }
  ],
  "page": 0, "size": 20, "totalElements": 1, "totalPages": 1, "from": 1, "to": 1
}
```

Errors: `q` longer than 100 characters, an unknown `category` or an invalid `size` → 400 `VALIDATION_FAILED`.

## Proof-document review → booking status

After a review, the backend publishes `VerificationReviewedEvent(verificationId, groupBookingId, orderId,
approved, note, reviewerId)`. `GroupVerificationListener` applies it in the same transaction:

- a **rejected** document rejects the booking and the order (`PENDING_VERIFICATION → REJECTED`), with the
  staff note as `rejectReason`;
- the booking is **approved** (`→ APPROVED`, then the deposit can be paid) once none of its documents is
  still pending.

After a rejection the customer uploads a new document, then calls `POST /orders/{id}/resubmit`.

Valid `documentType` values: `CONFIRMATION_LETTER`, `BENEFICIARY_LIST`, `MERIT_CERTIFICATE`, `ID_CARD`,
`PORTRAIT_PHOTO`, `OTHER`.

## Orders and group bookings (week 3)

All require login. Prices, discounts and the deposit are computed on the server from the catalog and
`group_policies`; a request only says what and how many.

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/orders` | Customer only (staff roles get 403) | Individual order → `PENDING_PAYMENT`, pay within `order.payment_timeout_minutes` (15) |
| POST | `/group-bookings` | Customer only (staff roles get 403) | Group order → `PENDING_VERIFICATION` (categories needing documents) or `AWAITING_DEPOSIT` |
| GET | `/group-policies` | Logged in | Group categories with their discounts, minimum size and deposit |
| GET | `/orders/me` | Owner | Own orders, newest first; `status` filter, paging |
| GET | `/orders` | Staff+ | All orders; filters `q` (code or email), `status`, `type`, `visitFrom`, `visitTo` |
| GET | `/orders/{id}` | Owner, staff+ | One order with items and group details |
| POST | `/orders/{id}/pay` | Owner; Staff+ for the balance | Owner: mock payment of an individual order (→ `PAID`) or a group deposit (→ `CONFIRMED`). Staff: the group pays the balance in cash at the counter on the visit day; on a `CONFIRMED` order this records a `CASH` / `REMAINING` payment signed by the staff member (→ `PAID`, receipt emailed). The customer cannot pay the balance (422) |
| POST | `/orders/{id}/cancel` | Owner, staff+ | Optional body `{"reason": "..."}`; not after full payment |
| POST | `/orders/{id}/resubmit` | Owner | Rejected group booking back to `PENDING_VERIFICATION`; needs at least one new pending document (else 422) |

Individual order body:

```json
{
  "visitDate": "2026-12-20",
  "items": [{ "ticketTypeId": 1, "quantity": 2 }, { "comboId": 9, "quantity": 2 }],
  "contactEmail": "optional, defaults to the account email",
  "contactPhone": "0901234567",
  "policyAccepted": true
}
```

Group booking body: `visitDate`, `category` (`PRESCHOOL`, `SOCIAL_WELFARE`, `REVOLUTIONARY_MERIT`,
`STANDARD`), `organizationName`, `organizationAddress`, `contactName`, `contactPhone`, `contactEmail`,
`guideLanguage` (`VI`/`EN`, or null for no guide), `note`, `policyAccepted`, and
`items: [{ "ticketTypeId", "visitorGroup", "quantity" }]` with `visitorGroup` one of `ADULT`, `CHILD`,
`STUDENT`, `TEACHER`, `BENEFICIARY`, `SUPPORT_STAFF`.

Rules:

- Visit date from today up to `booking.max_days_ahead` (30) days; today only until `ticket.sales_cutoff_time` (17:30, Vietnam time).
- Children under 1 m (`GATE_INFANT`) need an adult ticket; each product's `min_quantity` (tours: 6) and combo participant limits apply; an order must admit at least one person.
- Groups: at least `min_group_size` (10) gate tickets; only gate, train and tour tickets; one guide per 50 visitors (rounded up) when `guideLanguage` is set; deposit = `deposit_percent` (30%) of the total.
- Group discounts per policy: beneficiaries and support staff get their own percentage; students the visitor discount; in preschool groups one adult/teacher is free per 10 students; train tickets get the train discount.

State machine (`OrderStatus.next()`); every change is written to the audit log (`UPDATED`, entity `ORDER`)
and published as `OrderStatusChangedEvent(orderId, orderType, from, to)`:

```
PENDING_PAYMENT → PAID → COMPLETED            (or CANCELLED / EXPIRED)
PENDING_VERIFICATION → APPROVED → CONFIRMED → PAID → COMPLETED
        ↑   └→ REJECTED ─resubmit─┘
AWAITING_DEPOSIT → CONFIRMED → PAID → COMPLETED
```

Hooks for the other backend modules:

- E-tickets: listen to `OrderStatusChangedEvent` and issue the ticket when `to` is `PAID` (individual) or `CONFIRMED` (group).
- Document review: call `GroupBookingService.applyVerificationResult(groupBookingId, approved, reason, reviewerId)`; it is ignored once the order has left `PENDING_VERIFICATION`.

## Errors

Every error has the same body:

```json
{
  "timestamp": "2026-11-26T06:15:00Z",
  "status": 400,
  "code": "VALIDATION_FAILED",
  "message": "Dữ liệu không hợp lệ",
  "errors": [{ "field": "password", "message": "Mật khẩu phải có 8–64 ký tự, ..." }],
  "path": "/api/v1/auth/register",
  "requestId": "4356e066-5cc0-429f-86d5-ab5e1598414d"
}
```

| Code | HTTP | When |
|---|---|---|
| `VALIDATION_FAILED` | 400 | Invalid input; `errors` lists each field |
| `MALFORMED_REQUEST` | 400 | Body is not valid JSON |
| `INVALID_TOKEN` | 400 | Verification or reset link unknown, used or expired |
| `UNAUTHORIZED` | 401 | Not logged in, wrong credentials, or expired session |
| `FORBIDDEN` | 403 | The role may not do this |
| `EMAIL_NOT_VERIFIED` | 403 | Login before verifying the email |
| `ACCOUNT_DISABLED` | 403 | The account was deactivated |
| `RESOURCE_NOT_FOUND` | 404 | Unknown id or URL |
| `METHOD_NOT_ALLOWED` | 405 | Wrong HTTP method |
| `CONFLICT` | 409 | Duplicate email or code, or the record is in use |
| `PAYLOAD_TOO_LARGE` | 413 | Upload over 5 MB |
| `BUSINESS_RULE_VIOLATION` | 422 | Valid request that breaks a rule (e.g. demoting yourself) |
| `TOO_MANY_REQUESTS` | 429 | Too many failed logins; wait 15 minutes |
| `INTERNAL_ERROR` | 500 | Unexpected; details only in the server log, found via `requestId` |

## E-tickets

One QR e-ticket is issued per paid transaction. It is valid for 30 days from issue (`ticket.validity_days`),
and never expires before the end of its visit day (Vietnam time). It admits up to 4 people per scan (`ticket.max_people_per_scan`). The order state machine calls
`TicketService.issueTickets(orderId)` when an order becomes `PAID` (individual) or `CONFIRMED` (group).
The call is idempotent, and the QR image is emailed to the order's contact address after commit.

Entries per ticket: gate tickets and passes count `quantity × entries_per_unit` (a ticket book admits 10).
Each combo place counts as one person. Train, tour and guide services add no entries.

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/tickets/me?status=&orderId=&page=&size=&sort=issuedAt:desc` | Logged in | Own tickets; `orderId` gives one order's ticket (empty if the order is not yours) |
| GET | `/tickets/{id}` | Owner, Staff+ | Ticket details: entries used and remaining, status, validity. The QR token is never returned |
| GET | `/tickets/{id}/qr?size=300` | Owner, Staff+ | QR code PNG (100–1000 px, `Cache-Control: no-store`) |
| POST | `/tickets/{id}/resend-email` | Owner | Email the QR again (active tickets only, once per 5 minutes per ticket, else 429) |
| POST | `/orders/{orderId}/tickets` | Staff, Manager, Admin | Issue manually (idempotent); normally automatic |

The QR encodes `ZOOPASS:<token>` with 128 random bits.

## Gate check-in

Staff scan the QR at one of the zoo's three gates and admit 1–4 people per scan (`ticket.max_people_per_scan`).
Each scan is stored in `check_ins` and in the audit log (`TICKET_CHECKED_IN`). The ticket row is locked while
admitting, so two gates scanning the same QR cannot spend the same entries. When the last entry is used the
ticket becomes `USED`.

Gates: `NBK_MAIN` (Cổng chính Nguyễn Bỉnh Khiêm), `NBK_SIDE` (Cổng phụ Nguyễn Bỉnh Khiêm),
`NTMK` (Cổng Nguyễn Thị Minh Khai).

A ticket admits people only if all of these hold; otherwise the scan returns 422 with the reason:

- it is not revoked, used up or expired (30 days after issue);
- its order is still `PAID`, `CONFIRMED` or `COMPLETED`;
- today (Vietnam time) is on or after its visit date;
- it has at least as many entries left as the people entering.

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/check-ins/gates` | Staff+ | The gates, with labels, for the scanner's gate picker |
| POST | `/check-ins/lookup` | Staff+ | Read a QR without using it: `{code}` → holder, entries left, `canEnter`, `reason` |
| POST | `/check-ins` | Staff+ | Admit people: `{code, people: 1-4, gate}` → 201 with the scan and the ticket after it |
| GET | `/check-ins?gate=&staffId=&ticketId=&from=&to=&page=&size=&sort=scannedAt:desc` | Staff+ | Scan log; `from`/`to` are Vietnam dates (`yyyy-MM-dd`), both inclusive |
| GET | `/tickets/{ticketId}/check-ins` | Owner, Staff+ | Scans of one ticket, newest first |

`code` is what the scanner read (`ZOOPASS:<token>`) or the bare token typed by hand. An unknown code returns 404.

```json
POST /api/v1/check-ins
{ "code": "ZOOPASS:JvQXN0NgKGRYgmFbUWHESA", "people": 2, "gate": "NBK_MAIN" }

201
{
  "checkIn": { "id": 7, "ticketId": 3, "staffId": 12, "peopleCount": 2, "gate": "NBK_MAIN",
               "gateLabel": "Cổng chính Nguyễn Bỉnh Khiêm", "scannedAt": "2026-12-05T02:15:00Z" },
  "ticket": { "ticketId": 3, "orderCode": "ZP2612001", "holderName": "Nguyễn Văn A", "totalEntries": 3,
              "usedEntries": 2, "remainingEntries": 1, "maxPeoplePerScan": 4, "status": "ACTIVE",
              "validFrom": "2026-12-05", "expiresAt": "2027-01-04T02:00:00Z", "canEnter": true, "reason": null }
}
```

## Payments (VNPay sandbox)

Online payment goes through VNPay (API 2.1.0, sandbox `https://sandbox.vnpayment.vn`). Set
`VNPAY_TMN_CODE` and `VNPAY_HASH_SECRET` from the [sandbox registration](https://sandbox.vnpayment.vn/devreg/);
without them, creating a link returns 422.

What the order owes decides the payment:

| Order status | Purpose | Amount |
|---|---|---|
| `PENDING_PAYMENT` | `FULL` | `total_amount − paid_amount` |
| `APPROVED`, `AWAITING_DEPOSIT` | `DEPOSIT` | group deposit (`group_bookings.deposit_amount`) − paid |

The balance of a `CONFIRMED` group order is not paid online (422): staff record it as cash with `POST /orders/{id}/pay`.

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/orders/{orderId}/payments/vnpay` | Owner | 201 `{paymentId, transactionRef, purpose, amount, paymentUrl, expiresAt}`. Redirect the browser to `paymentUrl` |
| GET | `/orders/{orderId}/payments` | Owner, Staff+ | Payment attempts, newest first (`PENDING`, `SUCCESS`, `FAILED`, `CANCELLED`) |
| GET | `/payments/vnpay/ipn` | Public (VNPay) | Server-to-server result. Answers `{"RspCode","Message"}`: `00` ok, `01` unknown payment, `02` already settled, `04` wrong amount, `97` bad signature, `99` error |
| GET | `/payments/vnpay/return` | Public (browser) | Settles the payment if the IPN has not, then redirects to `{FRONTEND_URL}/payment/result?status=SUCCESS\|FAILED\|INVALID&orderId=` |

Flow:

1. The frontend calls `POST /orders/{id}/payments/vnpay` and redirects to `paymentUrl`. The link expires after
   15 minutes or at the order's payment deadline, whichever comes first.
2. The customer pays on VNPay (sandbox test card: bank NCB, see the VNPay sandbox docs).
3. VNPay calls the IPN and redirects the browser to the return URL. Both are checked by their HMAC-SHA512
   signature, merchant code and amount, and are idempotent: the first one settles the payment. On localhost VNPay
   cannot reach the IPN, so the return URL does it.
4. A successful payment publishes `PaymentSucceededEvent(paymentId, orderId, purpose, amount)` inside the same
   transaction. `OrderPaymentListener` adds the amount to `paid_amount` and moves the order through the state
   machine: deposit → `CONFIRMED`, full amount (or cash balance) → `PAID`. If the order was cancelled or expired while
   the customer was paying, VNPay still gets `00`; the payment stays `SUCCESS` for staff to refund and a warning
   is logged. After commit, a receipt email (HTML) goes to the order's contact address.
5. The frontend page `/payment/result` reads `status` and `orderId` and can call `GET /orders/{id}/payments`
   for details. It should never trust `status` alone for anything but display.

## Revenue reports (Manager, Admin)

Dates are Vietnam calendar days (`yyyy-MM-dd`), both inclusive, at most 366 days; the default is the last 30 days.
Revenue is money received: `SUCCESS` payments, by the Vietnam date they were paid.

| Method | Path | Description |
|---|---|---|
| GET | `/reports/revenue?from=&to=&groupBy=DAY\|MONTH` | `{summary, groupBy, series}`. `summary`: `totalRevenue`, `payments`, `orders`, `averagePerOrder`, `byOrderType[]`, `byPurpose[]` (`{key, payments, revenue}`). `series`: one `{period, orders, payments, revenue}` per day or month, empty periods with 0 (ready for a chart) |
| GET | `/reports/revenue/by-product?from=&to=` | `[{kind: TICKET\|COMBO, code, name, quantity, sales}]` for fully paid orders (`PAID`, `COMPLETED`) by visit date, best sellers first |
| GET | `/reports/revenue/export?from=&to=&groupBy=` | The series as CSV (UTF-8 with BOM so Excel shows Vietnamese correctly), downloaded as `zoopass-revenue-<from>_<to>.csv` |

## Emails and background jobs

HTML emails are Thymeleaf templates in `backend/src/main/resources/templates/email/` sharing `layout.html`
(inline styles for email clients). Each is sent as HTML with a plain-text alternative.

| Template | Sent when |
|---|---|
| `verify-email` | Registration, resend verification |
| `reset-password` | Forgot password |
| `payment-receipt` | A VNPay or counter cash payment is committed (after a group deposit it shows the balance to pay at the counter) |
| `visit-reminder` | 18:00 the day before the visit, for `PAID` / `CONFIRMED` orders |

Background jobs (`ScheduledJobs`, zoo time; crons under `app.jobs.*`, `-` switches one off):

| Job | Default | What it does |
|---|---|---|
| Unpaid order expiry (`OrderExpiryJob`) | every minute | `PENDING_PAYMENT` past its deadline → `EXPIRED` |
| Visit reminders | 18:00 daily | Email tomorrow's visitors once (sent reminders are kept in the audit log, so a rerun sends no duplicates) |
| Group expiry | 00:05 daily | `APPROVED` / `AWAITING_DEPOSIT` group orders past their visit date → `EXPIRED` |
| Stale payments | hourly | VNPay links still `PENDING` after a day → `CANCELLED` |
| Token cleanup | 03:30 daily | Delete used or expired login, verification and reset tokens older than 7 days |
