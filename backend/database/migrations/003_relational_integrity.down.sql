-- =============================================================================
-- Rollback Migration: 003_relational_integrity.down.sql
-- Project: TENZAL Luxury Resort (Phase 1 - P1-03)
-- Description:
--   Reverses 003_relational_integrity.sql by removing added indexes and foreign
--   key constraints, restoring legacy VARCHAR(64) types for order user refs,
--   and dropping the newly added bookings.user_id and orders.room_id columns.
--
-- WARNING — COLUMN DATA LOSS ON ROLLBACK:
--   Although this script does NOT drop any tables or delete any rows, executing
--   ALTER TABLE ... DROP COLUMN permanently discards all values stored in:
--     - bookings.user_id
--     - orders.room_id
--   Any relational ownership or room links written after Migration 003 was
--   applied cannot be recovered once dropped. ALWAYS take a full database
--   backup before running this rollback on staging or production data.
-- =============================================================================

BEGIN;

DROP INDEX IF EXISTS idx_order_status_history_changed_by_user_id;
DROP INDEX IF EXISTS idx_orders_room_id;
DROP INDEX IF EXISTS idx_orders_customer_id;
DROP INDEX IF EXISTS idx_bookings_status;
DROP INDEX IF EXISTS idx_bookings_user_id;

ALTER TABLE order_status_history
    DROP CONSTRAINT IF EXISTS fk_order_status_history_changed_by_user;

ALTER TABLE orders
    DROP CONSTRAINT IF EXISTS fk_orders_room_id;

ALTER TABLE orders
    DROP CONSTRAINT IF EXISTS fk_orders_customer_id;

ALTER TABLE bookings
    DROP CONSTRAINT IF EXISTS fk_bookings_user_id;

-- Restore legacy VARCHAR(64) types without losing existing ID values
ALTER TABLE order_status_history
    ALTER COLUMN changed_by_user_id TYPE VARCHAR(64)
    USING changed_by_user_id::TEXT;

ALTER TABLE orders
    ALTER COLUMN customer_id TYPE VARCHAR(64)
    USING customer_id::TEXT;

-- Remove newly introduced link columns
ALTER TABLE orders
    DROP COLUMN IF EXISTS room_id;

ALTER TABLE bookings
    DROP COLUMN IF EXISTS user_id;

COMMIT;
