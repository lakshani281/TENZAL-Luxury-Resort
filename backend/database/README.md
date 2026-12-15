# TENZAL Luxury Resort — Database Schema, Migrations & Seeds

This directory is the canonical entry point for initializing and migrating the PostgreSQL database across all TENZAL Luxury Resort backend modules.

## Canonical Execution Order

Run scripts in the exact order below (or use the canonical runner `backend/database/initDb.js`):

1. `backend/database/init.sql` — Core base schema (`roles`, `users`, `user_profiles`, `rooms`, `bookings`, `about_content`) and static RBAC roles (`admin`, `staff`, `guest`). **Production-safe: creates no default user accounts.**
2. `backend/src/database/migrations/001_create_food_ordering_tables.sql` — Food ordering tables (`food_categories`, `food_items`, `orders`, `order_details`, `order_status_history`), triggers, and base indexes.
3. `backend/database/migrations/003_relational_integrity.sql` — Cross-module foreign keys (`bookings.user_id`, `orders.customer_id`, `orders.room_id`, `order_status_history.changed_by_user_id`), pre-flight orphan validation, and relational lookup indexes.
4. `backend/database/migrations/004_security_and_booking_integrity.sql` — JWT revocation columns (`users.token_version`, `users.password_changed_at`) and concurrency-safe `booking_reference_seq` PostgreSQL sequence.
5. `backend/database/002_seed_food_menu.sql` — Deterministic, idempotent resort food menu catalog (5 categories, 15 items). Safe to run repeatedly without duplicating or overwriting administrator-edited items.
6. `backend/database/seeds/dev_seed.sql` — **Development/Test ONLY**. Seeds sample rooms, reconciled sample accounts with unique `bcryptjs` hashes, reconciled bookings, and draft About content.

## CLI Commands

From `backend/`:

```bash
# Production-safe schema & migrations only (no default accounts created)
npm run db:init

# Schema, migrations, and idempotent food menu catalog seed
npm run db:seed:menu

# Development/Test full setup (blocked automatically when NODE_ENV=production)
npm run db:seed:dev
```

## Rollback Scripts

Reversible migrations include matching `.down.sql` scripts:

- `backend/database/migrations/004_security_and_booking_integrity.down.sql`
- `backend/database/migrations/003_relational_integrity.down.sql`

Apply rollback scripts in reverse order (`004` before `003`) if reverting a migration.

## Development-Only Seed Accounts Notice

`backend/database/seeds/dev_seed.sql` is strictly for local development and automated testing and is refused by `initDb.js` whenever `NODE_ENV=production`.

- Accounts seeded in development: `admin@tenzal.com` (`admin`), `kasun@tenzal.com` (`staff`), `mfernando@tenzal.com` (`staff`, inactive), `amelia@example.com` (`guest`), `nimal@email.com` (`guest`), `sofia@email.com` (`guest`), `oliver@example.com` (`guest`).
- Each development account uses an individual `bcryptjs` hash (10 salt rounds) generated for the local development test password configured in automated test suites.
- Never seed `dev_seed.sql` into staging or production environments; create production administrator accounts through an operational bootstrap process with unique, high-entropy passwords.
