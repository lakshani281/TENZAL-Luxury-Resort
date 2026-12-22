# TENZAL Luxury Resort — Monorepo Platform

Full-stack hospitality platform for **TENZAL Luxury Resort (Haputale, Sri Lanka)** consisting of a unified Node.js/Express + PostgreSQL API, a React Native (Expo) guest mobile application, and a React + Vite administration dashboard.

> **Currency Standard:** All resort pricing (rooms, bookings, in-room dining, and Plan My Day itinerary estimates) is denominated in **Sri Lankan Rupees (LKR)**.

---

## Architecture Overview

| Module | Directory | Stack | Primary Entry Point |
| :--- | :--- | :--- | :--- |
| **Backend API** | [`backend/`](./backend) | Node.js, Express 4, PostgreSQL (`pg`), `jsonwebtoken`, `bcryptjs`, `helmet`, `cors` | `backend/server.js` |
| **Web Admin Dashboard** | [`web-admin/`](./web-admin) | React 19, Vite 7, Tailwind CSS 4, React Router 7 | `web-admin/src/main.jsx` |
| **Guest Mobile App** | [`mobile/`](./mobile) | React Native, Expo SDK 54, `expo-secure-store`, `@expo/vector-icons` | `mobile/App.js` |
| **Documentation** | [`docs/`](./docs) | API reference, security architecture, deployment & environment guides | [`docs/DEPLOYMENT_AND_SECURITY.md`](./docs/DEPLOYMENT_AND_SECURITY.md) |

### Core Implemented Capabilities

- **Authentication & Account Security:** JWT (`HS256` with `iss`/`aud` verification), rotating opaque refresh tokens with reuse-detection family revocation (`refresh_tokens`), server-side JWT revocation via `token_version` + `password_changed_at`, single-use SHA-256 hashed password reset (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`), email verification (`POST /api/auth/verify-email`, `POST /api/auth/resend-verification`), and constant-time login protection.
- **Role-Based Access Control (RBAC):** Strict allowlisted roles (`admin`, `staff`, `guest`), admin-only `/api/users/roles`, server-side protection against admin self-demotion, self-deactivation, self-deletion, and removing the final active administrator.
- **Rooms & Bookings:** Room catalog, availability lookup (PII-free), atomic overlap-protected booking creation (PostgreSQL `btree_gist` exclusion constraint `excl_bookings_no_room_overlap` + transactional locking), booking abuse limits (past-date, max stay nights, booking horizon, max pending bookings per guest), guest booking history (`GET /api/bookings/my-bookings`), policy-enforced cancellation (`PATCH /api/bookings/:id/cancel`), historical `total_amount` preservation on non-structural edits, and walk-in booking email-takeover prevention.
- **Stay-Verified In-Room Dining (Food Ordering):** Authenticated guest ordering verified transactionally against active `confirmed` / `checked_in` stays for today's resort date (`Asia/Colombo`), explicit staff-assisted ordering, zero-trust server-side integer-cents pricing with `FOR SHARE` row locking, 8-hex order codes (`ORD-YYYYMMDD-XXXXXXXX`), guest privacy sanitization, staff order workflow transitions, KPI statistics, and full Admin Category & Menu Item CRUD.
- **Destination Discovery & Plan My Day:** Live PostgreSQL destinations & categories API (`/api/destinations`), Admin CRUD in Web Admin, live Haputale itinerary generator (`POST /api/plans/generate`) powered by live destinations and dining items, and authenticated saved plans CRUD (`/api/plans`).
- **About Us & Resort Content:** Live resort narrative and highlights managed in Web Admin (`/api/about`) and displayed in the Mobile app.

---

## Quick Start (Local Development)

### Prerequisites

- **Node.js** 20+ and **npm** 10+
- **PostgreSQL** 15–18 (with standard `btree_gist` contrib extension available for booking overlap exclusion constraints)

### 1. Backend API Setup

```bash
cd backend
npm ci
cp .env.example .env
```

Edit `backend/.env` with your local PostgreSQL connection details (never commit `.env`), then initialize the tracked schema and development seeds:

```bash
# Production-safe schema & tracked migrations only (000..005)
npm run db:init

# Full local development setup (schema + menu catalog + destinations + dev accounts/bookings)
# Strictly refused outside NODE_ENV=development or NODE_ENV=test
npm run db:seed:dev

# Start API server (default http://localhost:5000)
npm run dev
```

### 2. Web Admin Setup

```bash
cd web-admin
npm ci
cp .env.example .env
npm run dev
# Opens Vite dev server on http://localhost:5173 (proxies /api -> http://localhost:5000)
```

### 3. Mobile App Setup

```bash
cd mobile
npm ci
cp .env.example .env
# Set EXPO_PUBLIC_API_URL in mobile/.env for your device/emulator target
npm start
```

See [`mobile/README.md`](./mobile/README.md) for Android Emulator (`10.0.2.2`), iOS Simulator (`localhost`), physical device LAN IP, and production HTTPS configuration.

---

## Testing & Verification Commands

Never run automated tests against a production or staging database. Use an isolated local PostgreSQL database for real-PG suites.

```bash
# Backend: In-memory & unit security/auth/food suites (6 suites)
cd backend
npm test

# Backend: All in-memory suites + Real PostgreSQL integration suites (9 suites)
# Requires isolated test PostgreSQL env vars (DB_USE_MEMORY=false)
npm run test:pg

# Backend: Migration 003 legacy overflow pre-flight & rollback suite (disposable DB only)
node tests/verifyMigration003Preflight.js

# Web Admin: Lint, production bundle build, and verification suites
cd web-admin
npm run lint
npm run build
node tests/verifyPhase1WebAdmin.mjs
node tests/verifyWebAdminAuth.mjs

# Mobile: Static architecture/integration checks and web bundle export check
cd mobile
node tests/verifyPhase1Mobile.mjs
npx expo export --platform web
```

---

## Environment Configuration Reference (Names & Purpose Only)

Full setup details and staging/production requirements are documented in [`docs/DEPLOYMENT_AND_SECURITY.md`](./docs/DEPLOYMENT_AND_SECURITY.md).

### Backend (`backend/.env.example`)

| Variable | Purpose | Required in Staging/Prod |
| :--- | :--- | :---: |
| `PORT` | HTTP listen port (default `5000`) | Optional |
| `NODE_ENV` | Runtime mode. Any value other than `development` or `test` enforces production hardening. | Yes (`production` / `staging`) |
| `RESORT_TIMEZONE` | Resort IANA timezone for stay-date checks (default `Asia/Colombo`) | Optional |
| `CORS_ORIGIN` | Comma-separated allowed browser origins (wildcard `*` rejected) | **Yes** |
| `TRUST_PROXY` | Express proxy hop count (`false`, `1`, etc.; `true` and `*` rejected) | Recommended (`1` behind LB) |
| `DATABASE_URL` | PostgreSQL connection URI (takes precedence over `DB_*`) | **Yes** (or `DB_*`) |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Discrete PostgreSQL parameters | **Yes** (if no `DATABASE_URL`) |
| `DB_SSL`, `DB_SSL_REJECT_UNAUTHORIZED`, `DB_SSL_CA` | PostgreSQL TLS settings (defaults ON with verification in prod) | Recommended |
| `DB_USE_MEMORY` | Dev/test-only in-memory mode (strictly rejected in staging/prod) | Must be `false` |
| `JWT_SECRET` | HS256 signing secret (minimum 32 bytes enforced in staging/prod) | **Yes** |
| `JWT_EXPIRES_IN`, `JWT_ISSUER`, `JWT_AUDIENCE` | Access token lifetime (`1h`) and claim pinning | Optional |
| `REFRESH_TOKEN_EXPIRES_DAYS` | Rotating refresh token lifetime in days (default `14`) | Optional |
| `PASSWORD_RESET_EXPIRES_MINUTES` | Single-use password reset token TTL (default `30`) | Optional |
| `EMAIL_VERIFY_EXPIRES_HOURS` | Email verification token TTL (default `24`) | Optional |
| `BCRYPT_SALT_ROUNDS` | Bcrypt work factor (default `12`, minimum `10`) | Optional |
| `BOOKING_MAX_STAY_NIGHTS`, `BOOKING_MAX_ADVANCE_DAYS`, `BOOKING_MAX_PENDING_PER_GUEST`, `BOOKING_CANCEL_CUTOFF_HOURS` | Configurable booking abuse & cancellation policies | Optional |
| `REDIS_URL` | Distributed rate-limiting store URL (see external dependencies below) | Required for multi-instance prod |
| `EMAIL_PROVIDER`, `EMAIL_FROM`, `WEB_ADMIN_URL`, `MOBILE_RESET_URL` | Outbound email provider (`resend`, `webhook`, `smtp`, or test-only `memory`) | **Yes** for live recovery emails |
| `RESEND_API_KEY` / `EMAIL_WEBHOOK_URL` / `SMTP_*` | Provider-specific credentials matching `EMAIL_PROVIDER` | Depends on provider |

### Frontend (`web-admin/.env.example` & `mobile/.env.example`)

| Variable | Module | Purpose |
| :--- | :--- | :--- |
| `VITE_API_URL` | Web Admin | API base URL (`/api` for Vite proxy in dev, `https://api.../api` in prod) |
| `EXPO_PUBLIC_API_URL` | Mobile | Authoritative backend origin (`https://api...` in prod; no trailing slash) |
| `EXPO_PUBLIC_DEV_LAN_IP` | Mobile | Optional LAN IP override during local Expo Go testing |

---

## Development vs. Testing vs. Staging vs. Production

- **Development (`NODE_ENV=development`):** Allows ephemeral JWT secret warning, local HTTP origins (`localhost:5173`), optional `DB_USE_MEMORY=true`, and `npm run db:seed:dev`.
- **Local Testing (`NODE_ENV=test`):** Uses an isolated disposable PostgreSQL test database (`tenzal_test_isolated`) plus `EMAIL_PROVIDER=memory` in-memory outbox for deterministic automated verification without external email credentials.
- **Staging (`NODE_ENV=staging`) & Production (`NODE_ENV=production`):** Treated identically as **production-hardened**. Requires strong 32+ byte `JWT_SECRET`, explicit `CORS_ORIGIN`, PostgreSQL credentials with TLS, forbids `DB_USE_MEMORY=true`, forbids `initDb.js --seed-dev`, forbids `EMAIL_PROVIDER=memory`, and hides internal database/stack details from clients.

---

## External Dependencies & Realistic Boundaries

The codebase implements complete internal abstractions, configuration hooks, and automated test harnesses, while the following external infrastructure must be provisioned before production launch:

1. **Email Provider (`RESEND_API_KEY`, `EMAIL_WEBHOOK_URL`, or `SMTP_*` + `nodemailer`):** Required to deliver live password reset, email verification, and booking emails. Without credentials, the API fails safely without logging or leaking tokens.
2. **Managed PostgreSQL with Automated Backups & TLS:** Required for persistent production data and `btree_gist` overlap protection.
3. **Redis Store (`REDIS_URL` + Redis client adapter):** Current rate limiting uses a bounded single-process in-memory Map; multi-instance production deployments require a shared Redis backend.
4. **Payment Gateway & PMS Folio Billing:** Not integrated. Bookings record reservation requests and historical totals; cancellations do not process refunds.
5. **Cloud Media Storage (S3/Cloudinary/R2):** Rooms, food items, and destinations currently store validated `http://`/`https://` image URLs rather than hosting binary file uploads on disk.
6. **Physical Android/iOS Device QA & EAS Production Builds:** Mobile has been verified via static checks and Expo web bundling, not on physical iOS/Android hardware.

---

## Additional Documentation

- [Database Schema, Tracked Migrations & Rollback Guide](./backend/database/README.md)
- [Food Ordering API Reference](./docs/food-ordering-api.md)
- [Deployment, API Catalog & Security Guide](./docs/DEPLOYMENT_AND_SECURITY.md)
- [Web Admin Guide](./web-admin/README.md)
- [Mobile App Guide](./mobile/README.md)
