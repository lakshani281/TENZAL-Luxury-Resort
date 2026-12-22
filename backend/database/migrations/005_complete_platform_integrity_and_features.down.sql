-- =============================================================================
-- Rollback Script: 005_complete_platform_integrity_and_features.down.sql
-- Project: TENZAL Luxury Resort
--
-- WARNING (NON-DESTRUCTIVE BY DEFAULT):
--   This rollback drops only constraints, indexes, triggers, and auxiliary
--   tables introduced in Migration 005. It intentionally does NOT drop
--   widened VARCHAR lengths or booking financial/cancellation columns so
--   historical booking/cancellation data is never silently destroyed.
--   Do NOT run rollbacks against a live production database while application
--   code expecting Migration 005 tables is deployed.
-- =============================================================================

BEGIN;

-- Drop triggers added in 005
DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
DROP TRIGGER IF EXISTS trg_user_profiles_updated_at ON user_profiles;
DROP TRIGGER IF EXISTS trg_rooms_updated_at ON rooms;
DROP TRIGGER IF EXISTS trg_bookings_updated_at ON bookings;
DROP TRIGGER IF EXISTS trg_about_content_updated_at ON about_content;
DROP TRIGGER IF EXISTS trg_destinations_updated_at ON destinations;
DROP TRIGGER IF EXISTS trg_saved_plans_updated_at ON saved_plans;

-- Drop constraints added in 005
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS excl_bookings_no_room_overlap;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS fk_orders_booking_id;
ALTER TABLE rooms DROP CONSTRAINT IF EXISTS chk_rooms_price_positive;
ALTER TABLE rooms DROP CONSTRAINT IF EXISTS chk_rooms_capacity_positive;
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS chk_bookings_guest_count_positive;
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS chk_bookings_total_non_negative;

-- Drop new performance indexes
DROP INDEX IF EXISTS idx_bookings_created_at_desc;
DROP INDEX IF EXISTS idx_bookings_check_in_active;
DROP INDEX IF EXISTS idx_bookings_check_out_active;
DROP INDEX IF EXISTS idx_orders_created_at_desc;
DROP INDEX IF EXISTS idx_orders_customer_status_created;
DROP INDEX IF EXISTS idx_orders_booking_id;
DROP INDEX IF EXISTS idx_order_status_history_order_id_history_id;
DROP INDEX IF EXISTS idx_users_created_at_desc;
DROP INDEX IF EXISTS idx_password_reset_tokens_user_id;
DROP INDEX IF EXISTS idx_password_reset_tokens_expires_at;
DROP INDEX IF EXISTS idx_email_verification_tokens_user_id;
DROP INDEX IF EXISTS idx_refresh_tokens_user_id;
DROP INDEX IF EXISTS idx_refresh_tokens_family_id;
DROP INDEX IF EXISTS idx_saved_plans_user_id;

-- Restore non-unique email lookup index if unique index is removed
DROP INDEX IF EXISTS uq_users_email_lower;
CREATE INDEX IF NOT EXISTS idx_users_email ON users (LOWER(email));

-- Drop ephemeral token tables (never holds financial records)
DROP TABLE IF EXISTS refresh_tokens;
DROP TABLE IF EXISTS email_verification_tokens;
DROP TABLE IF EXISTS password_reset_tokens;

-- Preserve saved_plans and booking audit/rate columns to prevent data loss.
-- Operators requiring full teardown in disposable test databases may explicitly drop them manually.

COMMIT;
