# TENZAL Luxury Resort — Web Admin Dashboard

React 19 + Vite 7 + Tailwind CSS 4 administration dashboard for TENZAL Luxury Resort staff and administrators.

---

## Operational Pages & RBAC

| Route | Page | Allowed Roles | Backing API |
| :--- | :--- | :--- | :--- |
| `/login` | Sign In | Public | `POST /api/auth/login` (rejects `guest` accounts before token storage) |
| `/forgot-password` | Password Recovery Request | Public | `POST /api/auth/forgot-password` |
| `/reset-password` | Password Reset Completion | Public | `POST /api/auth/reset-password` |
| `/` | Overview Dashboard | `admin`, `staff` | Live KPIs from `/api/rooms`, `/api/bookings`, `/api/food/orders/stats/overview`, `/api/users` |
| `/rooms` | Rooms & Suites Management | `admin`, `staff` (create/edit/deactivate: `admin`) | `/api/rooms` |
| `/bookings` | Bookings Management | `admin`, `staff` | Paginated `/api/bookings` (detail modal, lifecycle transitions, cancellation) |
| `/food-orders` | In-Room Dining Orders | `admin`, `staff` | Paginated `/api/food/orders`, `/api/food/orders/stats/overview`, status transitions |
| `/food-menu` | Culinary Menu & Categories | `admin`, `staff` (CRUD: `admin`; availability toggle: `admin`/`staff`) | `/api/food/categories`, `/api/food/items` |
| `/destinations` | Haputale Destinations | `admin`, `staff` (CRUD: `admin`) | `/api/destinations`, `/api/destinations/categories` |
| `/customers` | Guest Directory | `admin`, `staff` | Paginated `/api/users?role=guest` |
| `/staff-roles` | Staff & Access Control | `admin` | `/api/users`, `/api/users/roles` (self-demotion/self-deactivation guarded) |
| `/resort-content` | About TENZAL Content | `admin`, `staff` (publish/edit: `admin`) | `/api/about` |
| `/settings` | Account & Security | `admin`, `staff` | `/api/users/profile`, `/api/auth/change-password` |

---

## Setup & Configuration

```bash
cd web-admin
npm ci
cp .env.example .env
```

### Environment Variables (`web-admin/.env.example`)

- `VITE_API_URL` — Defaults to `/api` (proxied to `http://localhost:5000` by `vite.config.js` during local development). For staging/production deployments on a separate origin, set the full HTTPS API base URL (e.g., `https://api.tenzalresort.com/api`).

---

## Development, Build & QA Commands

```bash
cd web-admin

# Start local dev server (http://localhost:5173)
npm run dev

# Lint with oxlint
npm run lint

# Build production static bundle (outputs to dist/)
npm run build

# Run automated Web Admin verification suites
node tests/verifyPhase1WebAdmin.mjs
node tests/verifyWebAdminAuth.mjs
```

---

## UI & Auth Hardening Highlights

- **Preserved Login Form State:** `AuthContext` separates `isInitializing` (session restore) from `isSubmitting` (login request) so failed logins preserve email/password input and inline error messages without unmounting `LoginPage`.
- **No Guest Deadlock:** Non-staff accounts (`guest`) are rejected cleanly during admin login, and `ProtectedRoute` provides an explicit **Sign Out & Return to Login** action if an unauthorized session is ever encountered.
- **Responsive Navigation:** Desktop fixed sidebar seamlessly adapts to a slide-over mobile/tablet drawer with a hamburger trigger in `Header.jsx` and horizontally scrollable data tables.
