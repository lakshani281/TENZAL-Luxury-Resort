-- =============================================================================
-- Migration: 003_relational_integrity.sql
-- Project: TENZAL Luxury Resort (Phase 1 - P1-03)
-- Description:
--   Adds cross-module foreign keys and lookup indexes with pre-flight data
--   integrity checks. Preserves all existing records and NEVER deletes rows.
--
-- Foreign Keys Added:
--   1. bookings.user_id                           -> users(id)  ON DELETE SET NULL
--   2. orders.customer_id                         -> users(id)  ON DELETE SET NULL
--   3. orders.room_id                             -> rooms(id)  ON DELETE RESTRICT
--   4. order_status_history.changed_by_user_id    -> users(id)  ON DELETE SET NULL
--
-- Indexes Added:
--   - idx_bookings_user_id
--   - idx_bookings_status
--   - idx_orders_customer_id
--   - idx_orders_room_id
--   - idx_order_status_history_changed_by_user_id
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. bookings.user_id -> users(id)
-- -----------------------------------------------------------------------------
ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS user_id INTEGER;

-- Safely reconcile existing bookings to matching users by exact email match
-- without overwriting already populated user_id values or deleting unmatched walk-ins.
UPDATE bookings b
SET user_id = u.id
FROM users u
WHERE b.user_id IS NULL
  AND b.guest_email IS NOT NULL
  AND LOWER(TRIM(b.guest_email)) = LOWER(TRIM(u.email));

-- Pre-flight integrity validation: ensure no orphan bookings.user_id exist
DO $$
DECLARE
    orphan_count INTEGER;
    sample_ids TEXT;
BEGIN
    SELECT COUNT(*), STRING_AGG(b.id::TEXT, ', ' ORDER BY b.id)
    INTO orphan_count, sample_ids
    FROM bookings b
    LEFT JOIN users u ON u.id = b.user_id
    WHERE b.user_id IS NOT NULL
      AND u.id IS NULL;

    IF orphan_count > 0 THEN
        RAISE EXCEPTION 'Migration 003 aborted: % booking(s) have orphan user_id values not present in users(id). Affected booking IDs: %. Reconcile records manually before retrying.',
            orphan_count, sample_ids;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_bookings_user_id'
    ) THEN
        ALTER TABLE bookings
            ADD CONSTRAINT fk_bookings_user_id
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. orders.customer_id -> users(id)
--    Safely validates and converts legacy VARCHAR(64) column to INTEGER.
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    col_type TEXT;
    invalid_count INTEGER;
    invalid_ids TEXT;
    orphan_count INTEGER;
    orphan_ids TEXT;
BEGIN
    SELECT data_type
    INTO col_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'orders'
      AND column_name = 'customer_id';

    IF col_type IS NOT NULL AND col_type <> 'integer' THEN
        -- Detect non-empty values that cannot cleanly convert to a 32-bit positive PostgreSQL INTEGER
        -- (guards against both non-numeric strings and >2147483647 integer overflow using ordered CASE)
        SELECT COUNT(*), STRING_AGG(order_id::TEXT, ', ' ORDER BY order_id)
        INTO invalid_count, invalid_ids
        FROM orders
        WHERE customer_id IS NOT NULL
          AND TRIM(customer_id::TEXT) <> ''
          AND CASE
                WHEN TRIM(customer_id::TEXT) !~ '^[1-9][0-9]*$' THEN TRUE
                WHEN LENGTH(TRIM(customer_id::TEXT)) > 10 THEN TRUE
                WHEN TRIM(customer_id::TEXT)::BIGINT > 2147483647 THEN TRUE
                ELSE FALSE
              END;

        IF invalid_count > 0 THEN
            RAISE EXCEPTION 'Migration 003 aborted: % order(s) have invalid or out-of-range integer orders.customer_id values. Affected order_ids: %. Reconcile records manually before retrying.',
                invalid_count, invalid_ids;
        END IF;

        -- Detect numeric customer_id values that do not exist in users(id)
        SELECT COUNT(*), STRING_AGG(o.order_id::TEXT, ', ' ORDER BY o.order_id)
        INTO orphan_count, orphan_ids
        FROM orders o
        LEFT JOIN users u ON u.id = NULLIF(TRIM(o.customer_id::TEXT), '')::INTEGER
        WHERE o.customer_id IS NOT NULL
          AND TRIM(o.customer_id::TEXT) <> ''
          AND u.id IS NULL;

        IF orphan_count > 0 THEN
            RAISE EXCEPTION 'Migration 003 aborted: % order(s) reference non-existent users(id) in orders.customer_id. Affected order_ids: %. Reconcile records manually before retrying.',
                orphan_count, orphan_ids;
        END IF;

        ALTER TABLE orders
            ALTER COLUMN customer_id TYPE INTEGER
            USING NULLIF(TRIM(customer_id::TEXT), '')::INTEGER;
    ELSE
        -- Column is already INTEGER; still validate no orphans before adding FK
        SELECT COUNT(*), STRING_AGG(o.order_id::TEXT, ', ' ORDER BY o.order_id)
        INTO orphan_count, orphan_ids
        FROM orders o
        LEFT JOIN users u ON u.id = o.customer_id
        WHERE o.customer_id IS NOT NULL
          AND u.id IS NULL;

        IF orphan_count > 0 THEN
            RAISE EXCEPTION 'Migration 003 aborted: % order(s) reference non-existent users(id) in orders.customer_id. Affected order_ids: %. Reconcile records manually before retrying.',
                orphan_count, orphan_ids;
        END IF;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_orders_customer_id'
    ) THEN
        ALTER TABLE orders
            ADD CONSTRAINT fk_orders_customer_id
            FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE SET NULL;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 3. orders.room_id -> rooms(id)
-- -----------------------------------------------------------------------------
ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS room_id INTEGER;

-- Safely backfill room_id from rooms.room_number (supports both 'Room 3' and '3')
UPDATE orders o
SET room_id = r.id
FROM rooms r
WHERE o.room_id IS NULL
  AND (
      LOWER(TRIM(r.room_number)) = LOWER(TRIM(o.room_number))
      OR LOWER(TRIM(r.room_number)) = LOWER(REGEXP_REPLACE(TRIM(o.room_number), '^room\s+', '', 'i'))
  );

DO $$
DECLARE
    orphan_count INTEGER;
    orphan_ids TEXT;
    unmatched_count INTEGER;
BEGIN
    SELECT COUNT(*), STRING_AGG(o.order_id::TEXT, ', ' ORDER BY o.order_id)
    INTO orphan_count, orphan_ids
    FROM orders o
    LEFT JOIN rooms r ON r.id = o.room_id
    WHERE o.room_id IS NOT NULL
      AND r.id IS NULL;

    IF orphan_count > 0 THEN
        RAISE EXCEPTION 'Migration 003 aborted: % order(s) have orphan orders.room_id values not present in rooms(id). Affected order_ids: %.',
            orphan_count, orphan_ids;
    END IF;

    SELECT COUNT(*) INTO unmatched_count FROM orders WHERE room_id IS NULL;
    IF unmatched_count > 0 THEN
        RAISE NOTICE 'Migration 003 notice: % historical order(s) had unmatched room_number values and were preserved with room_id = NULL.', unmatched_count;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_orders_room_id'
    ) THEN
        ALTER TABLE orders
            ADD CONSTRAINT fk_orders_room_id
            FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE RESTRICT;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. order_status_history.changed_by_user_id -> users(id)
--    Safely validates and converts legacy VARCHAR(64) column to INTEGER.
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    col_type TEXT;
    invalid_count INTEGER;
    invalid_ids TEXT;
    orphan_count INTEGER;
    orphan_ids TEXT;
BEGIN
    SELECT data_type
    INTO col_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'order_status_history'
      AND column_name = 'changed_by_user_id';

    IF col_type IS NOT NULL AND col_type <> 'integer' THEN
        -- Detect non-empty values that cannot cleanly convert to a 32-bit positive PostgreSQL INTEGER
        -- (guards against both non-numeric strings and >2147483647 integer overflow using ordered CASE)
        SELECT COUNT(*), STRING_AGG(history_id::TEXT, ', ' ORDER BY history_id)
        INTO invalid_count, invalid_ids
        FROM order_status_history
        WHERE changed_by_user_id IS NOT NULL
          AND TRIM(changed_by_user_id::TEXT) <> ''
          AND CASE
                WHEN TRIM(changed_by_user_id::TEXT) !~ '^[1-9][0-9]*$' THEN TRUE
                WHEN LENGTH(TRIM(changed_by_user_id::TEXT)) > 10 THEN TRUE
                WHEN TRIM(changed_by_user_id::TEXT)::BIGINT > 2147483647 THEN TRUE
                ELSE FALSE
              END;

        IF invalid_count > 0 THEN
            RAISE EXCEPTION 'Migration 003 aborted: % order_status_history row(s) have invalid or out-of-range integer changed_by_user_id values. Affected history_ids: %. Reconcile records manually before retrying.',
                invalid_count, invalid_ids;
        END IF;

        SELECT COUNT(*), STRING_AGG(h.history_id::TEXT, ', ' ORDER BY h.history_id)
        INTO orphan_count, orphan_ids
        FROM order_status_history h
        LEFT JOIN users u ON u.id = NULLIF(TRIM(h.changed_by_user_id::TEXT), '')::INTEGER
        WHERE h.changed_by_user_id IS NOT NULL
          AND TRIM(h.changed_by_user_id::TEXT) <> ''
          AND u.id IS NULL;

        IF orphan_count > 0 THEN
            RAISE EXCEPTION 'Migration 003 aborted: % order_status_history row(s) reference non-existent users(id). Affected history_ids: %. Reconcile records manually before retrying.',
                orphan_count, orphan_ids;
        END IF;

        ALTER TABLE order_status_history
            ALTER COLUMN changed_by_user_id TYPE INTEGER
            USING NULLIF(TRIM(changed_by_user_id::TEXT), '')::INTEGER;
    ELSE
        SELECT COUNT(*), STRING_AGG(h.history_id::TEXT, ', ' ORDER BY h.history_id)
        INTO orphan_count, orphan_ids
        FROM order_status_history h
        LEFT JOIN users u ON u.id = h.changed_by_user_id
        WHERE h.changed_by_user_id IS NOT NULL
          AND u.id IS NULL;

        IF orphan_count > 0 THEN
            RAISE EXCEPTION 'Migration 003 aborted: % order_status_history row(s) reference non-existent users(id). Affected history_ids: %. Reconcile records manually before retrying.',
                orphan_count, orphan_ids;
        END IF;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_order_status_history_changed_by_user'
    ) THEN
        ALTER TABLE order_status_history
            ADD CONSTRAINT fk_order_status_history_changed_by_user
            FOREIGN KEY (changed_by_user_id) REFERENCES users(id) ON DELETE SET NULL;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 5. Relational & Query-Pattern Indexes (non-redundant)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_bookings_user_id
    ON bookings (user_id);

CREATE INDEX IF NOT EXISTS idx_bookings_status
    ON bookings (status);

CREATE INDEX IF NOT EXISTS idx_orders_customer_id
    ON orders (customer_id);

CREATE INDEX IF NOT EXISTS idx_orders_room_id
    ON orders (room_id);

CREATE INDEX IF NOT EXISTS idx_order_status_history_changed_by_user_id
    ON order_status_history (changed_by_user_id);

COMMIT;
