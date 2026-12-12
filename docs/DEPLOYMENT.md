# Deploying ZooPass

ZooPass has three parts: a PostgreSQL database, the Spring Boot API (`backend/`) and the React website
(`frontend/`). The website and the API should be served from **one address**: the website calls `/api/v1/...`
on its own origin, so there is no CORS to configure and the login cookie works.

Build the packages first (Windows PowerShell, from the project folder):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\pack.ps1
```

It creates `release/zoopass-docker.zip` (sources + Docker files, taken from the last commit) and
`release/zoopass-build.zip` (a ready `.jar`, the built website and `nginx.conf`).

**Demo data** (accounts for every role, 30 customers, orders, tickets...) is loaded by the backend itself when
the variable `SPRING_FLYWAY_LOCATIONS=classpath:db/migration,classpath:db/demo` is set. It loads once; later
starts do nothing. Leave the variable out for an empty database.

Pick **one** of the options below.

---

## Option A – A server with Docker (VPS, recommended)

Works on any Linux server (Ubuntu 22.04+, 1 GB RAM or more) with Docker and the Compose plugin.

1. Copy `release/zoopass-docker.zip` to the server and unzip it:
   ```bash
   unzip zoopass-docker.zip -d zoopass && cd zoopass
   ```
2. Create the settings file and edit it:
   ```bash
   cp .env.example .env
   nano .env
   ```
   Set at least `PUBLIC_URL` (e.g. `http://<server-ip>` or `https://zoopass.example.com`),
   `POSTGRES_PASSWORD` and `JWT_SECRET` (`openssl rand -base64 48`). Mail and VNPay are optional.
   `DEMO_DATA_LOCATIONS` (already in the file) loads the demo data; delete that line for an empty database.
3. Build and start everything:
   ```bash
   docker compose up -d --build
   docker compose logs -f backend      # wait for "Started ZooPassApplication", then Ctrl+C
   ```
4. Open `PUBLIC_URL` in a browser and log in, e.g. `admin@zoopass.test` / `Admin123!`.
   Swagger UI: `<PUBLIC_URL>/swagger-ui.html`. Health: `curl http://127.0.0.1:8080/actuator/health`.

**HTTPS with a domain** (needed for VNPay in production and for a Secure cookie): point the domain to the server
and put a reverse proxy in front of port 80, for example Caddy (`caddy reverse-proxy --from zoopass.example.com
--to localhost:80`) or Nginx + Certbot. Then set `PUBLIC_URL=https://...` and `REFRESH_COOKIE_SECURE=true` in
`.env` and run `docker compose up -d` again.

Update to a new version: unzip the new package over the folder (keep `.env`) and run
`docker compose up -d --build`. Data stays in the Docker volumes `db-data` and `backend-uploads`.

Backup: `docker compose exec -T db pg_dump -U zoopass zoopass > backup.sql`.

---

## Option B – Free cloud hosting: Render (API + database) and Vercel (website)

1. Push the repository to GitHub.
2. **Render → New PostgreSQL** (free). Copy its *Internal Database URL*
   `postgresql://USER:PASSWORD@HOST/DB` and turn it into the three variables the backend reads:
   `DB_URL=jdbc:postgresql://HOST:5432/DB`, `DB_USERNAME=USER`, `DB_PASSWORD=PASSWORD`.
3. **Render → New Web Service** from the repository: Root Directory `backend`, Runtime **Docker**,
   Health Check Path `/actuator/health`. Environment variables:

   | Variable | Value |
      |---|---|
   | `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | from step 2 |
   | `JWT_SECRET` | 48 random characters |
   | `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS` | the Vercel address, e.g. `https://zoopass.vercel.app` |
   | `REFRESH_COOKIE_SECURE` | `true` |
   | `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET` | sandbox values (optional) |
   | `VNPAY_RETURN_URL` | `https://zoopass.vercel.app/api/v1/payments/vnpay/return` |
   | `SPRING_MAIL_*`, `MAIL_FROM` | optional |
   | `SPRING_FLYWAY_LOCATIONS` | `classpath:db/migration,classpath:db/demo` (demo data) |

4. **Vercel → New Project** from the repository: Root Directory `frontend`, Framework *Vite*, build
   `npm run build`, output `dist`. Add `frontend/vercel.json` so that Vercel forwards the API to Render (same
   origin for the browser) and sends every page to the React app:
   ```json
   {
     "rewrites": [
       { "source": "/api/(.*)", "destination": "https://<your-render-service>.onrender.com/api/$1" },
       { "source": "/(.*)", "destination": "/index.html" }
     ]
   }
   ```
5. The demo data is loaded by the backend on its first start (the `SPRING_FLYWAY_LOCATIONS` variable above).
   Loading it by hand also works: `psql "<external database url>?sslmode=require" -f database\seed-data.sql`, but
   some networks block outside connections to the database.
6. Note: the free Render service sleeps after 15 minutes without traffic; the first request then takes ~1 minute.
   Uploaded proof documents are lost when a free service restarts (no persistent disk).

---

## Option C – Hosting without Docker (Java + web server)

Use `release/zoopass-build.zip`:

1. Create a PostgreSQL 14+ database and user.
2. Run the API (Java 21+), e.g. as a systemd service:
   ```bash
   SPRING_PROFILES_ACTIVE=prod DB_URL=jdbc:postgresql://localhost:5432/zoopass DB_USERNAME=zoopass \
   DB_PASSWORD=... JWT_SECRET=... FRONTEND_URL=https://zoopass.example.com \
   CORS_ALLOWED_ORIGINS=https://zoopass.example.com UPLOAD_DIR=/var/lib/zoopass/uploads \
   java -jar backend/zoopass-backend.jar
   ```
   Flyway creates the tables on the first start. Add
   `SPRING_FLYWAY_LOCATIONS=classpath:db/migration,classpath:db/demo` for the demo data.
3. Serve the `frontend/` folder with Nginx using the included `nginx.conf`: change `root` to the folder and
   `proxy_pass http://backend:8080` to `http://127.0.0.1:8080`.

---

## Demo accounts (demo data)

| Role | Email | Password |
|---|---|---|
| Admin | admin@zoopass.test | Admin123! |
| Manager | manager@zoopass.test | Manager123! |
| Staff | staff@zoopass.test | Staff123! |
| Customer | customer@zoopass.test | Customer123! |
| Customers | khach01 … khach30@zoopass.test | Customer123! |

These passwords are public. Change them (Profile → Đổi mật khẩu) on a site that stays online.

## Checklist after deploying

- [X] The home page loads, and refreshing `/tickets` does not give a 404.
- [X] Log in as each role; the session survives a page reload (refresh cookie works).
- [X] Buy a ticket (VNPay sandbox, or "Trả nhanh (Test)"), then see the QR under "Vé của tôi".
- [X] Staff: review a group document, check in a QR, record a group's cash balance.
- [X] Manager: ticket types and combos; Admin: users and audit log.
- [ ] `/swagger-ui.html` opens.
