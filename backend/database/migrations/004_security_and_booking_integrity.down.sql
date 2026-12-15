-- =============================================================================
-- Rollback Migration: 004_security_and_booking_integrity.down.sql
-- Project: TENZAL Luxury Resort (Phase 1 - P1-04)
-- Description:
--   Reverses 004_security_and_booking_integrity.sql without dropping tables
--   or deleting any user or booking records.
-- =============================================================================

BEGIN;

DROP SEQUENCE IF EXISTS booking_reference_seq;

ALTER TABLE users
    DROP CONSTRAINT IF EXISTS chk_users_token_version_non_negative;

ALTER TABLE users
    DROP COLUMN IF EXISTS password_changed_at;

ALTER TABLE users
    DROP COLUMN IF EXISTS token_version;

COMMIT;
