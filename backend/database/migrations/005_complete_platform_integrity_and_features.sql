-- =============================================================================
-- Migration: 005_complete_platform_integrity_and_features.sql
-- Project: TENZAL Luxury Resort
-- Description:
--   1. Aligns bookings column widths with validators & user schema
--      (guest_email VARCHAR(150), guest_phone VARCHAR(50)).
--   2. Adds booking historical rate snapshot (booked_price_per_night),
--      cancellation metadata (cancelled_at, cancellation_reason, cancelled_by),
--      check-in/check-out timestamps, and extended lifecycle statuses.
--   3. Adds orders.booking_id FK linking verified in-room dining to stays.
--   4. Adds users.email_verified / email_verified_at and security token tables:
--      - password_reset_tokens (SHA-256 hashed, single-use, expiring)
--      - email_verification_tokens (SHA-256 hashed, single-use, expiring)
--      - refresh_tokens (rotating token families with revocation tracking)
--   5. Adds saved_plans table for Plan My Day backend persistence.
--   6. Enforces DB-level case-insensitive unique user emails, safe conditional
--      PostgreSQL btree_gist booking overlap exclusion constraint, missing
--      CHECK constraints, missing query indexes, updated_at triggers, and
--      removes redundant indexes.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Bookings Schema Alignment, Rate Snapshot, Cancellation & Stay Lifecycle
-- -----------------------------------------------------------------------------
ALTER TABLE bookings
    ALTER COLUMN guest_email TYPE VARCHAR(150);

ALTER TABLE bookings
    ALTER COLUMN guest_phone TYPE VARCHAR(50);

ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS booked_price_per_night DECIMAL(10, 2);

ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS cancellation_reason VARCHAR(500);

ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS cancelled_by INTEGER REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ;

ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS checked_out_at TIMESTAMPTZ;

-- Backfill historical booked_price_per_night without modifying total_amount
UPDATE bookings
SET booked_price_per_night = ROUND(
    total_amount / GREATEST((check_out - check_in), 1),
    2
)
WHERE booked_price_per_night IS NULL
  AND total_amount IS NOT NULL;

-- Expand bookings.status CHECK constraint safely to include checked_in & checked_out
DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT c.conname
    INTO constraint_name
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'bookings'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
      AND pg_get_constraintdef(c.oid) ILIKE '%pending%'
    LIMIT 1;

    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE bookings DROP CONSTRAINT %I', constraint_name);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_bookings_status_valid'
    ) THEN
        ALTER TABLE bookings
            ADD CONSTRAINT chk_bookings_status_valid
            CHECK (status IN ('pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'completed'));
    END IF;
END $$;

-- Additional safe domain checks on rooms & bookings
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rooms_price_positive') THEN
        ALTER TABLE rooms ADD CONSTRAINT chk_rooms_price_positive CHECK (price_per_night > 0);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rooms_capacity_positive') THEN
        ALTER TABLE rooms ADD CONSTRAINT chk_rooms_capacity_positive CHECK (capacity > 0);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bookings_guest_count_positive') THEN
        ALTER TABLE bookings ADD CONSTRAINT chk_bookings_guest_count_positive CHECK (guest_count > 0);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bookings_total_non_negative') THEN
        ALTER TABLE bookings ADD CONSTRAINT chk_bookings_total_non_negative CHECK (total_amount >= 0);
    END IF;
END $$;

-- Conditional DB-level double-booking exclusion constraint using btree_gist
-- Verifies extension availability safely so restricted PostgreSQL hosts do not fail migration.
DO $$
DECLARE
    has_conflicts INTEGER;
BEGIN
    BEGIN
        CREATE EXTENSION IF NOT EXISTS btree_gist;
    EXCEPTION
        WHEN insufficient_privilege OR undefined_file OR feature_not_supported THEN
            RAISE NOTICE 'Migration 005 notice: btree_gist extension is not available or lacks privilege; relying on transactional FOR UPDATE overlap locking.';
            RETURN;
    END;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'excl_bookings_no_room_overlap'
    ) THEN
        SELECT COUNT(*) INTO has_conflicts
        FROM bookings a
        JOIN bookings b
          ON a.room_id = b.room_id
         AND a.id < b.id
         AND a.status NOT IN ('cancelled')
         AND b.status NOT IN ('cancelled')
         AND a.check_in < b.check_out
         AND a.check_out > b.check_in;

        IF has_conflicts > 0 THEN
            RAISE NOTICE 'Migration 005 notice: % existing overlapping booking pair(s) found; skipping excl_bookings_no_room_overlap until historical overlaps are resolved.', has_conflicts;
        ELSE
            ALTER TABLE bookings
                ADD CONSTRAINT excl_bookings_no_room_overlap
                EXCLUDE USING gist (
                    room_id WITH =,
                    daterange(check_in, check_out, '[)') WITH &&
                )
                WHERE (status NOT IN ('cancelled'));
        END IF;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Orders -> Bookings Relational Link
-- -----------------------------------------------------------------------------
ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS booking_id INTEGER;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_orders_booking_id'
    ) THEN
        ALTER TABLE orders
            ADD CONSTRAINT fk_orders_booking_id
            FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE SET NULL;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 3. User Email Verification & Security Token Tables
-- -----------------------------------------------------------------------------
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

-- Enforce DB-level case-insensitive email uniqueness safely
DO $$
DECLARE
    dup_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO dup_count
    FROM (
        SELECT LOWER(email) FROM users GROUP BY LOWER(email) HAVING COUNT(*) > 1
    ) d;

    IF dup_count = 0 THEN
        DROP INDEX IF EXISTS idx_users_email;
        CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower ON users (LOWER(email));
    ELSE
        RAISE NOTICE 'Migration 005 notice: % duplicate case-insensitive user email group(s) detected; keeping non-unique idx_users_email until reconciled.', dup_count;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    requested_ip VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    family_id VARCHAR(64) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    replaced_by_hash CHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- 4. Plan My Day Saved Plans Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS saved_plans (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    available_time VARCHAR(50) NOT NULL,
    budget_lkr INTEGER NOT NULL CHECK (budget_lkr > 0),
    interests TEXT[] NOT NULL DEFAULT '{}',
    travel_mode VARCHAR(50) NOT NULL,
    travellers_count INTEGER NOT NULL DEFAULT 1 CHECK (travellers_count >= 1 AND travellers_count <= 20),
    itinerary JSONB NOT NULL DEFAULT '[]'::jsonb,
    estimated_total_lkr INTEGER NOT NULL DEFAULT 0 CHECK (estimated_total_lkr >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_saved_plans_title_not_empty CHECK (LENGTH(TRIM(title)) > 0)
);

-- -----------------------------------------------------------------------------
-- 5. Performance Indexes & Redundant Index Cleanup
-- -----------------------------------------------------------------------------
DROP INDEX IF EXISTS idx_user_profiles_user_id;
DROP INDEX IF EXISTS idx_bookings_reference;

CREATE INDEX IF NOT EXISTS idx_bookings_created_at_desc
    ON bookings (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bookings_check_in_active
    ON bookings (check_in)
    WHERE status NOT IN ('cancelled');

CREATE INDEX IF NOT EXISTS idx_bookings_check_out_active
    ON bookings (check_out)
    WHERE status NOT IN ('cancelled');

CREATE INDEX IF NOT EXISTS idx_orders_created_at_desc
    ON orders (created_at DESC, order_id DESC);

CREATE INDEX IF NOT EXISTS idx_orders_customer_status_created
    ON orders (customer_id, status, created_at DESC, order_id DESC);

CREATE INDEX IF NOT EXISTS idx_orders_booking_id
    ON orders (booking_id);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id_history_id
    ON order_status_history (order_id, history_id ASC);

CREATE INDEX IF NOT EXISTS idx_users_created_at_desc
    ON users (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_id
    ON password_reset_tokens (user_id);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires_at
    ON password_reset_tokens (expires_at);

CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_user_id
    ON email_verification_tokens (user_id);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id
    ON refresh_tokens (user_id);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id
    ON refresh_tokens (family_id);

CREATE INDEX IF NOT EXISTS idx_saved_plans_user_id
    ON saved_plans (user_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. Consistent updated_at Triggers across Core Tables
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    tbl TEXT;
    trg TEXT;
BEGIN
    FOR tbl IN
        SELECT unnest(ARRAY['users', 'user_profiles', 'rooms', 'bookings', 'about_content', 'destinations', 'saved_plans'])
    LOOP
        IF to_regclass('public.' || tbl) IS NOT NULL THEN
            trg := 'trg_' || tbl || '_updated_at';
            EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', trg, tbl);
            EXECUTE format(
                'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()',
                trg,
                tbl
            );
        END IF;
    END LOOP;
END $$;

COMMIT;
