# TENZAL Luxury Resort — API Catalog, Security & Deployment Guide

This guide documents the complete backend API surface, security architecture, environment configuration rules, and staging/production deployment checklist.

---

## 1. Complete Backend API Catalog (`backend/server.js`)

### System Health

| Method | Path | Auth | Behavior |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Liveness & DB readiness check (`200` / `503`); hides internal DB diagnostics in production-hardened mode |
| `GET` | `/api/db-health` | `admin` in staging/prod; open in dev/test | Detailed PostgreSQL connectivity and timestamp check |

### Authentication & Recovery (`/api/auth`)

| Method | Path | Auth | Rate Limiter | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | `authLimiter` | Register guest account (`email_verified=false`), returns access + refresh token, queues verification email |
| `POST` | `/api/auth/login` | Public | `authLimiter` | Authenticate user (constant-time dummy hash check on unknown email), returns access + refresh token |
| `POST` | `/api/auth/refresh` | Public (refresh token body) | `refreshLimiter` | Rotates refresh token; revokes entire token family on replay (`401 REFRESH_TOKEN_REUSED`) |
| `POST` | `/api/auth/logout` | Optional Bearer + optional refresh token | — | Atomically increments `token_version` (only if token matches current version) and revokes refresh token |
| `GET` | `/api/auth/me` | Authenticated | — | Current authenticated user + profile |
| `PUT` | `/api/auth/change-password` | Authenticated | `passwordLimiter` | Updates password, bumps `token_version`, revokes all refresh tokens |
| `POST` | `/api/auth/forgot-password` | Public | `passwordLimiter` | Issues single-use SHA-256 hashed reset token, sends email, always returns generic `200` |
| `POST` | `/api/auth/reset-password` | Public | `passwordLimiter` | Validates single-use token, updates password, bumps `token_version`, revokes all refresh tokens |
| `POST` | `/api/auth/verify-email` | Public | `passwordLimiter` | Consumes single-use verification token (`{ token }` in JSON body) and sets `email_verified=true` |
| `POST` | `/api/auth/resend-verification` | Authenticated | `passwordLimiter` | Re-issues email verification token for unverified account |

### Users & RBAC (`/api/users`)

| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/users/profile` | Authenticated | View own profile |
| `PUT` | `/api/users/profile` | Authenticated | Update own profile (normalizes empty `date_of_birth` to `NULL`) |
| `PUT` | `/api/users/change-password` | Authenticated | Alias for password change (`passwordLimiter`) |
| `GET` | `/api/users/roles` | `admin` | List RBAC roles |
| `GET` | `/api/users` | `admin`, `staff` | List users (`role`, `search`, `is_active`, optional `page`/`limit`; HPP-protected) |
| `GET` | `/api/users/:id` | `admin`, `staff` | Single user details |
| `POST` | `/api/users` | `admin` | Create user with role assignment |
| `PUT` | `/api/users/:id` | `admin` | Update user (blocks self-demotion, self-deactivation, last-admin removal) |
| `PATCH` | `/api/users/:id/status` | `admin` | Activate/deactivate account (blocks self-deactivation & last-admin deactivation) |
| `PATCH` | `/api/users/:id/role` | `admin` | Update role (blocks self-demotion & last-admin demotion; revokes target's JWTs) |
| `DELETE` | `/api/users/:id` | `admin` | Delete user (blocks self-deletion & last-admin deletion) |

### Rooms (`/api/rooms`)

| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/rooms` | Optional JWT | Lists rooms (public sees only `active` rooms without internal `notes`; staff/admin can filter all) |
| `GET` | `/api/rooms/:id` | Optional JWT | Single room details |
| `GET` | `/api/rooms/:id/availability` | Public | PII-free reserved date windows (`check_in`, `check_out`, `status`) |
| `POST` | `/api/rooms` | `admin` | Create room |
| `PUT` | `/api/rooms/:id` | `admin` | Update room (normalizes empty `size_sqm` to `NULL`) |
| `PATCH` | `/api/rooms/:id/status` | `admin` | Change status (`active`, `maintenance`, `inactive`; blocks deactivating checked-in rooms) |
| `DELETE` | `/api/rooms/:id` | `admin` | Delete room (strictly blocked if historical bookings exist; returns `409`) |

### Bookings (`/api/bookings`)

| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/bookings/my-bookings` | Authenticated | Paginated bookings owned by `req.user.id` (never exposes unverified email-matched walk-ins) |
| `POST` | `/api/bookings` | Optional JWT | Create booking (`bookingCreateLimiter`; validates past dates, stay <=30 nights, horizon <=540 days, <=3 pending per guest, overlap prevention) |
| `GET` | `/api/bookings` | `admin`, `staff` | Paginated booking listing (`status`, `search`, `room_id`, `page`, `limit`) |
| `GET` | `/api/bookings/:id` | Authenticated (Owner or `admin`/`staff`) | Booking details (`user_id` ownership check prevents walk-in takeover) |
| `PUT` | `/api/bookings/:id` | `admin`, `staff` | Update booking (preserves historical `total_amount` on notes-only edits; blocks structural edits on completed/cancelled bookings) |
| `PATCH` | `/api/bookings/:id/status` | `admin`, `staff` | Transition status (`pending` → `confirmed`/`cancelled`, `confirmed` → `checked_in`/`completed`/`cancelled`, `checked_in` → `checked_out`/`completed`; re-checks overlaps on reactivation) |
| `PATCH` | `/api/bookings/:id/cancel` | Authenticated (Owner or `admin`/`staff`) | Policy-enforced cancellation (24h cutoff for guests; records `cancelled_at` & `cancellation_reason`) |

### Food Ordering (`/api/food`), Destinations (`/api/destinations`), Plan My Day (`/api/plans`), About (`/api/about`)

- **Food Ordering & Menu Admin:** See [`docs/food-ordering-api.md`](./food-ordering-api.md).
- **Destinations:** `GET /api/destinations`, `GET /api/destinations/categories`, `GET /api/destinations/:id`, `POST /api/destinations/categories` (`admin`), plus `admin`/`staff` `POST /api/destinations`, `PUT /api/destinations/:id`, and `PATCH /api/destinations/:id/status`.
- **Plan My Day:** `POST /api/plans/generate` (public live itinerary generator), `GET /api/plans`, `POST /api/plans`, `DELETE /api/plans/:id` (authenticated owner-scoped CRUD).
- **About Us:** `GET /api/about` (public), `PUT /api/about` (`admin` only).

---

## 2. Security Configuration Guide

### Environment Classification (`backend/config/envConfig.js`)

Any `NODE_ENV` value other than explicit `development` or `test` (including `production`, `staging`, `qa`, or unset) activates **production-hardened mode**:

1. **JWT Hardening:** `JWT_SECRET` is mandatory and must be at least **32 bytes** (`openssl rand -hex 32`). Tokens are strictly signed and verified with `HS256`, `iss` (`JWT_ISSUER`), and `aud` (`JWT_AUDIENCE`).
2. **CORS Policy:** `CORS_ORIGIN` must explicitly list allowed HTTPS origins (comma-separated). Wildcard `*` is rejected at startup.
3. **Trust Proxy:** Defaults to `false`. Behind a reverse proxy/load balancer, set an exact hop count (`TRUST_PROXY=1`). `TRUST_PROXY=true` and `TRUST_PROXY=*` are rejected at startup to prevent `X-Forwarded-For` IP spoofing.
4. **PostgreSQL TLS & Credentials:** `DB_USE_MEMORY=true` is rejected. Missing `DATABASE_URL` / `DB_PASSWORD` fails fast at startup. TLS defaults to enabled (`rejectUnauthorized: true`) unless `DB_SSL=false` is explicitly configured.
5. **Security Headers & Body Limits:** `helmet` enforces protective HTTP headers and removes `X-Powered-By`. Express JSON/urlencoded parsers enforce a `100kb` payload limit.
6. **Error Sanitization:** `middleware/errorHandler.js` maps PostgreSQL SQLSTATE codes (`22001`, `22003`, `22007`, `22008`, `22P02`, `23505`, `23503`, `23514`, `23P01`, `40P01`) to safe HTTP responses (`400`/`409`/`422`/`503`) without leaking SQL queries, stack traces, or credentials. Safe client-facing codes (`ACCOUNT_DEACTIVATED`, `TOKEN_REVOKED`, `ROOM_DELIVERY_UNAUTHORIZED`, etc.) are explicitly allowlisted.
7. **Seed Guard:** `node database/initDb.js --seed-dev` refuses to execute outside `development` or `test`.

---

## 3. Staging & Production Deployment Checklist

### Pre-Deployment Infrastructure Requirements

- [ ] **PostgreSQL 15–18 Managed Instance:** Enable TLS, automated daily backups with point-in-time recovery, and confirm `btree_gist` extension privileges (`CREATE EXTENSION IF NOT EXISTS btree_gist`).
- [ ] **Run Tracked Migrations Only:** Execute `NODE_ENV=production npm run db:init` (and optionally `--seed-menu` / `--seed-destinations`). Never run `--seed-dev`.
- [ ] **Provision Initial Admin Account:** Create the initial production `admin` user securely via an operational script with a unique, strong password (`>=12` chars) and `email_verified=TRUE`.
- [ ] **Configure Email Transport:** Provision `EMAIL_PROVIDER=resend` (+ `RESEND_API_KEY`), `EMAIL_PROVIDER=webhook` (+ `EMAIL_WEBHOOK_URL`), or `EMAIL_PROVIDER=smtp` (+ `nodemailer` & `SMTP_*`), and set `WEB_ADMIN_URL` / `MOBILE_RESET_URL` to your HTTPS frontend URLs.
- [ ] **Rate Limiting at Scale:** Single-instance deployments are protected by bounded in-memory rate limiters. For multi-instance horizontal scaling, wire `REDIS_URL` to a managed Redis instance using a shared Redis store adapter.
- [ ] **Deploy Web Admin (`web-admin/`):** Build with `VITE_API_URL=https://api.your-domain.com/api npm run build` and host `dist/` over HTTPS with SPA fallback (`index.html`). Add the Web Admin HTTPS origin to backend `CORS_ORIGIN`.
- [ ] **Configure Mobile Builds (`mobile/`):** Set `EXPO_PUBLIC_API_URL=https://api.your-domain.com` in EAS build profiles (`eas.json`) and test on physical iOS and Android devices prior to store release.
- [ ] **Observability & Error Tracking:** Configure centralized structured log aggregation (redacting `Authorization` headers and secrets) and external uptime/APM monitoring against `GET /api/health`.
