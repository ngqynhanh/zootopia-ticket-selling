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

## Endpoints (week 2)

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
| PUT | `/users/me/password` | Logged in | `{currentPassword, newPassword}` |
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

One QR e-ticket is issued per paid transaction. It is valid for 30 days from issue (`ticket.validity_days`)
and admits up to 4 people per scan (`ticket.max_people_per_scan`). The order state machine calls
`TicketService.issueTickets(orderId)` when an order becomes `PAID` (individual) or `CONFIRMED` (group).
The call is idempotent, and the QR image is emailed to the order's contact address after commit.

Entries per ticket: gate tickets and passes count `quantity × entries_per_unit` (a ticket book admits 10).
Each combo place counts as one person. Train, tour and guide services add no entries.

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/tickets/me?status=&page=&size=&sort=issuedAt:desc` | Logged in | Own tickets |
| GET | `/tickets/{id}` | Owner, Staff+ | Ticket details: entries used and remaining, status, validity. The QR token is never returned |
| GET | `/tickets/{id}/qr?size=300` | Owner, Staff+ | QR code PNG (100–1000 px, `Cache-Control: no-store`) |
| POST | `/tickets/{id}/resend-email` | Owner | Email the QR again (active tickets only) |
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
