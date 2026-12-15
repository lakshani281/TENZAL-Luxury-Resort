-- =============================================================================
-- Migration: 004_security_and_booking_integrity.sql
-- Project: TENZAL Luxury Resort (Phase 1 - P1-04)
-- Description:
--   1. Adds JWT revocation tracking columns to users:
--      - users.token_version (INTEGER NOT NULL DEFAULT 0)
--      - users.password_changed_at (TIMESTAMPTZ)
--   2. Adds concurrency-safe PostgreSQL sequence booking_reference_seq
--      synchronized past the highest existing TZ-NNNN booking reference.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. JWT Revocation & Password Change Invalidation Columns on users
-- -----------------------------------------------------------------------------
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMP WITH TIME ZONE;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_token_version_non_negative'
    ) THEN
        ALTER TABLE users
            ADD CONSTRAINT chk_users_token_version_non_negative
            CHECK (token_version >= 0);
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Concurrency-Safe Booking Reference Sequence (TZ-1001, TZ-1002, ...)
-- -----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS booking_reference_seq
    START WITH 1001
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

DO $$
DECLARE
    max_ref_num BIGINT;
    seq_last BIGINT;
    seq_called BOOLEAN;
    target_val BIGINT;
BEGIN
    SELECT COALESCE(MAX(SUBSTRING(reference FROM '^TZ-([0-9]+)$')::BIGINT), 1000)
    INTO max_ref_num
    FROM bookings;

    SELECT last_value, is_called
    INTO seq_last, seq_called
    FROM booking_reference_seq;

    target_val := GREATEST(max_ref_num, 1000);

    IF NOT seq_called OR seq_last < target_val THEN
        PERFORM setval('booking_reference_seq', target_val, TRUE);
    END IF;
END $$;

COMMIT;
