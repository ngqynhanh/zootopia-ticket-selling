# ZooPass

[![CI](https://github.com/ngqynhanh/zoopass-deploy/actions/workflows/ci.yml/badge.svg)](https://github.com/ngqynhanh/zoopass-deploy/actions/workflows/ci.yml)

Online ticketing and visit planning for Saigon Zoo (Thảo Cầm Viên Sài Gòn). Visitors buy gate tickets and
experience combos online, pay with VNPay and get QR e-tickets by email. Schools and organisations book group
visits with proof documents for discounts. Staff review those documents and scan tickets at the gate. Managers
maintain the catalog, and admins manage accounts and read the audit log.

Final project for the Web Application Development course.

> The zoo's prices and policies are used as realistic reference data only. ZooPass is not an official Saigon
> Zoo service.

**Live demo:** <https://zoopass.vercel.app> · API docs (Swagger): <https://zoopass.vercel.app/swagger-ui.html>

The API runs on Render's free tier, which sleeps after 15 minutes without traffic. The first request after a
pause can take about a minute.

## Team

| Member | Role |
|---|---|
| Nguyễn Quỳnh Anh | Backend and database: schema, authentication, orders, payments, deployment |
| Đoàn Hiển Long | Backend: business logic and order functions (joined in week 3) |
| Nguyễn Ngọc Phương Như | Frontend and UI: React pages, forms, responsive layout |

## Test accounts

All demo accounts are email-verified.

| Role | Email | Password | Can do |
|---|---|---|---|
| Admin | `admin@zoopass.test` | `Admin123!` | Everything below, plus user management and the audit log |
| Manager | `manager@zoopass.test` | `Manager123!` | Revenue dashboard, ticket type and combo management |
| Staff | `staff@zoopass.test` | `Staff123!` | Review group proof documents, gate check-in, cash payments |
| Customer | `customer@zoopass.test` | `Customer123!` | Buy tickets and combos, group booking, my orders and QR tickets |

There are also 30 customers `khach01@zoopass.test` … `khach30@zoopass.test`, all with password `Customer123!`.

## Features

- **Accounts:** registration with email verification, JWT login with refresh-token rotation, login rate limit,
  password reset, profile and password change.
- **Four roles** (Admin, Manager, Staff, Customer) with role-based access on every endpoint and page.
- **Catalog:** ticket types and combos with full CRUD, soft delete and restore, multi-field search, filters,
  multi-column sorting and pagination (10, 20, 50 or 100 per page).
- **Orders:** cart and checkout, price rules by visitor group, payment deadline with automatic expiry,
  cancellation.
- **Group bookings:** group quote by policy (minimum size, free guides, discounts), proof document upload, staff
  review and resubmission.
- **Payments:** VNPay sandbox with signed return and IPN callbacks, and cash payments at the counter.
- **E-tickets:** QR codes sent by email, gate check-in with entry counting.
- **FAQ search:** public API with PostgreSQL full-text search (`tsvector` + GIN index), best matches first.
- **Revenue dashboard** for managers and admins: Chart.js bar chart by day or month and a doughnut chart, with date ranges and CSV export.
- **Operations:** audit log of important changes, scheduled jobs (unpaid order expiry, group booking expiry, stale payment cleanup,
  visit reminder emails, expired token cleanup),
  structured error responses.

## Screenshots

| Home | Ticket prices |
|---|---|
| ![Home page](docs/screenshots/home.png) | ![Ticket price list](docs/screenshots/tickets.png) |
| **Experience combos** | **My orders (customer)** |
| ![Combos](docs/screenshots/combos.png) | ![My orders with QR tickets](docs/screenshots/my-orders.png) |
| **Counter and gate (staff)** | **Ticket type management (manager)** |
| ![Staff dashboard](docs/screenshots/staff-dashboard.png) | ![Ticket type management](docs/screenshots/manager-ticket-types.png) |
| **User management (admin)** | **Audit log (admin)** |
| ![User management](docs/screenshots/admin-users.png) | ![Audit log](docs/screenshots/admin-audit-logs.png) |

Mobile (375 × 667):

<img src="docs/screenshots/mobile-home.png" alt="Home page on mobile" width="300">

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 3, React Router 7, React Hook Form + Zod, Axios, Chart.js 4 |
| Backend | Java 21, Spring Boot 3.5.6 (Web, Security, Data JPA, Validation, Mail), Flyway, JJWT, springdoc-openapi |
| Database | PostgreSQL 16 (14 or newer works) |
| Payments | VNPay sandbox |
| Deployment | Docker and Docker Compose; Render (API and database) and Vercel (website) for the live demo |

## Prerequisites

- **With Docker:** Docker Desktop (or Docker Engine) with the Compose plugin. Nothing else is needed.
- **Without Docker:**
  - JDK 21 or newer and Maven 3.9 or newer;
  - Node.js 20 or newer and npm 9 or newer;
  - PostgreSQL 14 or newer.

## Run locally

### Option A: Docker (recommended)

From the project root:

```bash
cp .env.example .env
```

Edit `.env` and set at least `POSTGRES_PASSWORD` and `JWT_SECRET` (32 or more random characters, for example from
`openssl rand -base64 48`). Then start everything:

```bash
docker compose up -d --build
```

| URL | What |
|---|---|
| <http://localhost> | Website |
| <http://localhost/swagger-ui.html> | Swagger UI |
| <http://localhost/api/v1/ticket-types> | A public API endpoint |

The demo data is loaded on the first start because `.env.example` sets `DEMO_DATA_LOCATIONS`. Remove that line
for an empty database.

### Option B: Without Docker

1. Create the database once (as the PostgreSQL superuser):

   ```sql
   CREATE USER zoopass WITH PASSWORD 'zoopass';
   CREATE DATABASE zoopass OWNER zoopass;
   ```

2. Start the backend on <http://localhost:8080>. Flyway creates the tables on the first start; the
   `SPRING_FLYWAY_LOCATIONS` variable also loads the demo data:

   ```bash
   cd backend
   SPRING_FLYWAY_LOCATIONS=classpath:db/migration,classpath:db/demo mvn spring-boot:run
   ```

3. Start the frontend on <http://localhost:5173>:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

More detail: [backend/README.md](backend/README.md), [frontend/README.md](frontend/README.md) and
[database/README.md](database/README.md).

## Environment variables

Copy `.env.example` to `.env`; every variable is explained in that file. The main ones:

| Variable | Required | Purpose |
|---|---|---|
| `JWT_SECRET` | yes (prod) | Key that signs access tokens, 32 or more characters |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | yes (Docker) | Database created by Docker Compose |
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | yes (without Docker) | JDBC connection of the backend |
| `PUBLIC_URL` | yes (Docker) | Public address of the site, used in email links and the VNPay return URL |
| `SPRING_PROFILES_ACTIVE` | no | `prod` (generic error messages) or `dev` (detailed errors) |
| `DEMO_DATA_LOCATIONS` / `SPRING_FLYWAY_LOCATIONS` | no | Loads the demo data on the first start |
| `SPRING_MAIL_HOST`, `SPRING_MAIL_USERNAME`, `SPRING_MAIL_PASSWORD` | no | SMTP server; without it emails are written to the log |
| `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET` | no | VNPay sandbox; without them online payment is disabled |
| `REFRESH_COOKIE_SECURE` | no | `true` when the site is served over HTTPS |

The full list for the backend is in [backend/README.md](backend/README.md#environment-variables).

## Run the tests

Backend tests (unit and integration tests; the integration tests start an embedded PostgreSQL, so no database
needs to be running):

```bash
cd backend
mvn test
```

Frontend checks (lint, then a type-checked production build):

```bash
cd frontend
npm run lint
npm run build
```

GitHub Actions runs both on every push and pull request ([.github/workflows/ci.yml](.github/workflows/ci.yml));
the badge at the top shows the result for `main`.

## Repository layout

```
├── backend/          Spring Boot REST API (Maven project, Dockerfile)
├── frontend/         React + TypeScript app (Vite, Dockerfile, nginx.conf, vercel.json)
├── database/
│   ├── schema.sql        all tables, constraints, indexes and triggers in one file
│   ├── seed-data.sql     demo data for psql (loads the backend's demo migration)
│   ├── ER-diagram.png    ER diagram (all tables)
│   ├── ER-diagram-conceptual.png  conceptual ERD from week 1
│   └── ER-diagram.md     ER diagram in Mermaid (all 23 tables)
├── docs/
│   ├── API.md            API reference
│   ├── DEPLOYMENT.md     deployment guide (Docker server, Render + Vercel, plain Java)
│   ├── CONTRIBUTING.md   branches, commit messages and coding standards
│   └── screenshots/
├── .github/workflows/ci.yml  CI: backend tests, frontend lint and build
├── scripts/pack.ps1  builds the release packages
├── docker-compose.yml
├── .env.example
└── LICENSE
```

## Documentation

- [docs/API.md](docs/API.md): every endpoint with roles, parameters and error codes. Swagger UI is also served by
  the backend at `/swagger-ui.html`.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): how to deploy.
- [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md): how the team works.
- [database/README.md](database/README.md): schema design, constraints, indexes and the demo data.

## Known issues and limitations

- **Cold start:** the free Render service sleeps after 15 minutes without traffic, so the first request then
  takes about a minute.
- **Uploaded files on the live demo:** Render's free tier has no persistent disk, so proof documents uploaded
  there are lost when the service restarts. Docker Compose keeps them in a volume.
- **Emails:** without SMTP settings, emails (verification, password reset, e-tickets) are only written to the
  server log.
- **Payments:** VNPay runs in sandbox mode only; no real money is charged.
- **No admin screens yet** for zones, activities, animals and FAQs: their data comes from the database
  migrations.

## License

[MIT](LICENSE)
