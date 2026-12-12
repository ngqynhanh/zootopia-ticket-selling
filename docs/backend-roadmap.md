# Backend roadmap

Backend: Nguyễn Quỳnh Anh, joined in week 3 by Đoàn Hiển Long. Frontend: Nguyễn Ngọc Phương Như.
This file says what the backend has and what comes next. Commit `e06fc07` ("first commit") still holds
drafts of later SQL blocks. Restore one with the command below, then **read, adapt and test it**
before committing:

```bash
git checkout e06fc07 -- <path>
```

## Week 1 – done

- [x] ERD: `database/ER-diagram.md`
- [x] SQL schema with constraints, FKs and indexes: `V1__init_schema.sql` (13 core tables + 2 junction tables)
- [x] Spring Boot skeleton:
  - config, Swagger;
  - audit base entities;
  - `GlobalExceptionHandler`;
  - request-id logging;
  - Docker.

## Week 2 – done (branch `feature/week2-auth-crud`)

- [x] `V2`: `user_tokens`, `audit_logs`, `system_settings`.
- [x] `V3`: reference data (ticket prices, group policies, combos, settings).
- [x] Spring Security:
  - stateless JWT (15 min) and BCrypt;
  - `@PreAuthorize` role checks;
  - CORS and security headers;
  - 401/403 errors in the `ApiError` format.
- [x] Auth flows:
  - register, then verify by email;
  - login with a rate limit (5 failures / 15 min → 429);
  - refresh-token rotation in an HttpOnly cookie, with reuse detection;
  - logout;
  - forgot / reset password.
- [x] Profile (`/users/me`) and admin user management: search/filter/sort/paging, create, role change, deactivate.
- [x] Audit log: service plus admin API.
- [x] Ticket type and combo CRUD:
  - public search with at least 5 filters;
  - manager create, update, soft delete and restore.
- [x] Dev profile seeds `admin@ / manager@ / staff@ / customer@zoopass.test`.
- [x] 56 automated tests (embedded PostgreSQL).

## Week 3 – Business logic (done)

| # | Task | Owner | Branch |
|---|---|---|---|
| 1 | ✅ Orders: individual order with server-side pricing; date rules (up to 30 days ahead, same-day sales until 17:30); infant needs an adult ticket; tours need at least 6 tickets | Đoàn Hiển Long | `feature/orders` |
| 2 | ✅ Group booking: pricing strategy per group category; guides = ceil(visitors / 50); 30% deposit | Đoàn Hiển Long | `feature/group-booking` |
| 3 | ✅ Order state machine (valid transitions only, history in the audit log) | Đoàn Hiển Long | `feature/order-state` |
| 4 | ✅ Proof-document upload (type/size/magic-byte checks) and the Staff review queue | Nguyễn Quỳnh Anh | `feature/upload-review` |
| 5 | ✅ QR e-ticket generation (one QR per transaction, 4 people per scan, valid 30 days) | Nguyễn Quỳnh Anh | `feature/e-ticket` |

**Contracts between the two backend developers.** Tasks 4–5 run in parallel with 1–3. They meet only at
these points:

- **Entities:** `Order`, `OrderItem`, `GroupBooking` and the `OrderStatus` enum are written by task 1–2
  only. Tasks 4–5 do not map these tables. Where they need data from them (e.g. "who owns this group
  booking?"), they use read-only SQL queries.
- **Review → booking status (task 4 → 2/3):** when staff review a document, `VerificationService`
  publishes `VerificationReviewedEvent(verificationId, groupBookingId, orderId, approved, note, reviewerId)`.
  The group-booking code listens with `@EventListener`. It decides the booking's `verification_status`
  (e.g. approved when all documents are approved) and the order transition
  `PENDING_VERIFICATION → APPROVED / REJECTED`. ✅ `GroupVerificationListener`.
- **Payment → e-ticket (task 3 → 5):** when an order becomes `PAID` (individual) or `CONFIRMED`
  (group), the state machine calls `TicketService.issueTickets(Long orderId)`. ✅ `OrderTicketListener`
  (on `OrderStatusChangedEvent`); `OrderEndToEndTest` covers both hand-overs.
- **Flyway versions:** V4 is reserved for tasks 1–3 and V5 for tasks 4–5. Ask before taking another number.
- Each task is merged through a pull request that the other backend developer reviews.

## Week 4 – Search & advanced features

- [x] `check_ins` table (`V5`) and the gate check-in API (`/check-ins`, 3 gates, 1–4 people per scan).
- [x] `faqs` (full-text search), `animals`, `notifications`, `user_saved_activities`: migration `V6` (from the SQL blocks in `e06fc07`).
- [x] VNPay sandbox: payment link, IPN and return URL (`/orders/{id}/payments/vnpay`); `OrderPaymentListener` moves the order on.
- [x] HTML email templates (Thymeleaf): verification, password reset, payment receipt, visit reminder.
- [x] Scheduled jobs (`ScheduledJobs`): visit reminders, group expiry, stale payment links, token cleanup.
- [x] Revenue reports (`/reports/revenue`, by product, CSV export) for managers.

## Week 5 – Deploy (done)

- [x] Demo data (`db/demo/R__demo_data.sql`, loaded by Flyway when `classpath:db/demo` is enabled, or by hand with
  `database/seed-data.sql`): demo accounts for every role, 30 customers, zones, activities, animals, FAQs,
  56 orders with items, payments, e-tickets and gate scans, promotions and proof documents to review (~410 records on top of the reference data).
- [x] Full stack in Docker Compose: PostgreSQL + backend (prod profile) + frontend (nginx serves the build and
  forwards `/api` to the backend, so the site has one origin).
- [x] `scripts/pack.ps1` builds the release packages; `docs/DEPLOYMENT.md` explains Docker / Render + Vercel / plain Java hosting.
