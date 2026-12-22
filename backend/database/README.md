# TENZAL Luxury Resort — Database Schema, Tracked Migrations & Seeds

This directory is the canonical entry point for initializing, tracking, migrating, and seeding PostgreSQL across all TENZAL Luxury Resort backend modules.

## Tracked Migration System (`schema_migrations`)

`backend/database/initDb.js` creates and maintains a `schema_migrations` table (`id`, `filename`, `checksum`, `applied_at`):

- Every schema migration has a **unique canonical identifier** (`000_...` through `005_...`), safely resolving the legacy `002` filename prefix collision between `src/database/migrations/002_create_destinations_table.sql` (schema) and `database/002_seed_food_menu.sql` (idempotent catalog seed) without renaming existing files.
- Each applied migration records a **SHA-256 checksum** (CRLF-normalized) and is skipped on subsequent runs, making startup and re-execution strictly idempotent and non-destructive.
- Rollback scripts (`.down.sql`) are **never executed automatically**; they exist strictly for controlled manual operator recovery after taking a database backup.

## Canonical Execution Order

Run via `backend/database/initDb.js`:

1. **`000_core_base_schema`** — `backend/database/init.sql`  
   Core tables (`roles`, `users`, `user_profiles`, `rooms`, `bookings`, `about_content`) and static RBAC roles (`admin`, `staff`, `guest`). Production-safe: creates no default user accounts.
2. **`001_food_ordering_tables`** — `backend/src/database/migrations/001_create_food_ordering_tables.sql`  
   Food ordering schema (`food_categories`, `food_items`, `orders`, `order_details`, `order_status_history`), triggers, and base indexes.
3. **`002_destinations_tables`** — `backend/src/database/migrations/002_create_destinations_table.sql`  
   Destination discovery schema (`destination_categories`, `destinations`) and indexes.
4. **`003_relational_integrity`** — `backend/database/migrations/003_relational_integrity.sql`  
   Cross-module foreign keys (`bookings.user_id`, `orders.customer_id`, `orders.room_id`, `order_status_history.changed_by_user_id`), pre-flight integer-overflow/orphan validation, and lookup indexes.
5. **`004_security_and_booking_integrity`** — `backend/database/migrations/004_security_and_booking_integrity.sql`  
   JWT revocation columns (`users.token_version`, `users.password_changed_at`) and concurrency-safe `booking_reference_seq`.
6. **`005_complete_platform_integrity_and_features`** — `backend/database/migrations/005_complete_platform_integrity_and_features.sql`  
   - Account security & recovery tables: `password_reset_tokens`, `email_verification_tokens`, `refresh_tokens`, plus `users.email_verified` & `users.email_verified_at`.
   - Booking lifecycle & data integrity: `bookings.cancelled_at`, `bookings.cancellation_reason`, `bookings.checked_in_at`, `bookings.checked_out_at`, `checked_in`/`checked_out` statuses, widened `guest_email` (150) & `guest_phone` (30), and PostgreSQL `btree_gist` room overlap exclusion constraint (`excl_bookings_no_room_overlap` when `btree_gist` is available).
   - Food order stay link & indexes: `orders.booking_id` FK (`ON DELETE SET NULL`), composite customer/room/booking indexes.
   - Plan My Day persistence: `saved_plans` table (`ON DELETE CASCADE` on `users(id)`).

### Optional Idempotent Seeds

- **Food Menu Catalog (`--seed-menu`):** `backend/database/002_seed_food_menu.sql` (5 categories, 15 dishes in LKR). Non-destructive (`ON CONFLICT DO NOTHING`); never overwrites admin edits.
- **Destinations Catalog (`--seed-destinations`):** `backend/database/seeds/destinations_seed.sql` (5 categories, 8 Haputale highland attractions). Non-destructive and idempotent.
- **Development & Test Seed (`--seed-dev`):** `backend/database/seeds/dev_seed.sql`. **Strictly refused outside `NODE_ENV=development` or `NODE_ENV=test`** (checked before loading DB credentials). Seeds sample LKR rooms, reconciled test accounts with individual `bcryptjs` hashes, reconciled bookings (including active checked-in stay `TZ-1049`), and draft About content.

## CLI Commands

From `backend/`:

```bash
# Production-safe schema & tracked migrations only (000..005, no default users)
npm run db:init

# Schema + tracked migrations + idempotent food menu catalog seed
npm run db:seed:menu

# Schema + tracked migrations + idempotent Haputale destinations catalog seed
npm run db:seed:destinations

# Development/Test full setup (automatically refused in staging/production)
npm run db:seed:dev
```

## Manual Rollback Scripts

Always back up your database before running any `.down.sql` script. Apply in reverse order:

1. `backend/database/migrations/005_complete_platform_integrity_and_features.down.sql`
2. `backend/database/migrations/004_security_and_booking_integrity.down.sql`
3. `backend/database/migrations/003_relational_integrity.down.sql`

> [!WARNING]
> Rolling back migrations `005` or `003` drops newly introduced columns/tables (`password_reset_tokens`, `refresh_tokens`, `saved_plans`, `bookings.user_id`, `orders.room_id`, etc.) and permanently removes data stored in those structures. Never run rollback scripts on production without a verified backup and rollback plan.

## Development-Only Accounts Notice

`backend/database/seeds/dev_seed.sql` seeds local accounts (`admin@tenzal.com`, `kasun@tenzal.com`, `mfernando@tenzal.com`, `amelia@example.com`, `nimal@email.com`, `sofia@email.com`, `oliver@example.com`) strictly for local development and automated test suites. Never run `dev_seed.sql` in staging or production; provision production administrator accounts via an operational bootstrap process with unique high-entropy passwords.
