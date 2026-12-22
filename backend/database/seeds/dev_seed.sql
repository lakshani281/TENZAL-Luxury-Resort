-- =============================================================================
-- TENZAL Luxury Resort - Development & Test Seed Data ONLY
-- File: backend/database/seeds/dev_seed.sql
-- =============================================================================
-- WARNING:
--   DO NOT EXECUTE THIS FILE AGAINST A PRODUCTION DATABASE.
--   This script creates sample development accounts with known test hashes,
--   sample rooms (LKR pricing), reconciled sample bookings, and draft content.
--   Use backend/database/initDb.js --seed-dev in development/test ONLY.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Sample Resort Rooms (3 boutique rooms, LKR per night)
-- -----------------------------------------------------------------------------
INSERT INTO rooms (
    id, room_number, name, description, type, price_per_night,
    capacity, size_sqm, amenities, image_url, status, notes
)
VALUES
    (
        1, '3', 'Uva Valley View Room',
        'Panoramic views overlooking the misty valley with traditional hand-crafted furniture.',
        'Deluxe', 38000.00, 2, 22.0,
        ARRAY['Four-poster bed', 'Balcony', 'Valley view'],
        'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80',
        'active', 'Valley facing, morning sunlight'
    ),
    (
        2, '4', 'Bridal Suite, Uva Valley',
        'Luxury suite featuring an artisan canopy bed, freestanding deep-soaking bathtub, and kitchenette.',
        'Suite', 45000.00, 2, 35.0,
        ARRAY['Canopy bed', 'Kitchen', 'Bathtub', 'Balcony'],
        'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80',
        'active', 'Special honeymoon setup available'
    ),
    (
        3, '5', 'Indian Ocean View Room',
        'Elevated vantage point offering endless horizon vistas, rainfall shower, and teak private terrace.',
        'Ocean View', 42000.00, 2, 35.0,
        ARRAY['Four-poster bed', 'Shower', 'Balcony'],
        'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=800&q=80',
        'active', 'High demand room'
    )
ON CONFLICT DO NOTHING;

SELECT setval(
    pg_get_serial_sequence('rooms', 'id'),
    GREATEST(COALESCE((SELECT MAX(id) FROM rooms), 1), 1)
);

-- -----------------------------------------------------------------------------
-- 2. Reconciled Development Users (7 users: 1 admin, 2 staff, 4 guests)
-- -----------------------------------------------------------------------------
INSERT INTO users (id, name, email, password_hash, role_id, is_active, last_login_at, created_at, updated_at)
VALUES
    (1, 'Nadeesha Perera', 'admin@tenzal.com', '$2b$10$2co0duJDRAnJdQuq8OyT8eOQ4L6ivNmA2Yy0aeZzF9jC4t46O7n3.', 1, TRUE, CURRENT_TIMESTAMP, '2024-01-10 09:00:00+00', CURRENT_TIMESTAMP),
    (2, 'Kasun Silva', 'kasun@tenzal.com', '$2b$10$TlUWEPCy9jjoEijrZ9ptJOi.5ju0zDEljAxods0EqCIDWs9s.bXWK', 2, TRUE, '2026-06-24 08:14:00+00', '2024-03-15 10:30:00+00', CURRENT_TIMESTAMP),
    (3, 'M. Fernando', 'mfernando@tenzal.com', '$2b$10$w0OpaYPKdb.9YpV3/Mnf6uJsGjLjilO.sJ3aeX4Wq/gzbkylm5FXi', 2, FALSE, '2026-06-21 16:45:00+00', '2024-04-01 11:00:00+00', CURRENT_TIMESTAMP),
    (4, 'Amelia Hart', 'amelia@example.com', '$2b$10$kIgcbhkU10qclJvyzz3yM.TtHOjPFEVgJ/2Ast/Ml0ZEpOymEPljm', 3, TRUE, '2026-06-24 07:30:00+00', '2024-05-12 14:20:00+00', CURRENT_TIMESTAMP),
    (5, 'Nimal Perera', 'nimal@email.com', '$2b$10$dwpNte77jd7iZaWxb8mVUORGvYbI1MtA1YcOkpDL4jZYKnAYPf6RO', 3, TRUE, '2026-06-23 18:00:00+00', '2024-06-02 08:15:00+00', CURRENT_TIMESTAMP),
    (6, 'Sofia Chen', 'sofia@email.com', '$2b$10$86GXf7PaMJHjejLcZy8fv./9pGHvYh1XB0WrWGyJ8PGK312vqJ/A2', 3, TRUE, '2026-06-24 09:10:00+00', '2024-06-18 12:45:00+00', CURRENT_TIMESTAMP),
    (7, 'Oliver James', 'oliver@example.com', '$2b$10$l0bUvttFUAtqphr3ykHzCOMg.NPqv98I3UnpGyLCGyqbz1tqru6Ae', 3, TRUE, '2026-06-21 11:00:00+00', '2024-06-20 10:00:00+00', CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

-- Mark seeded development accounts as email-verified when Migration 005 is present
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'email_verified'
    ) THEN
        UPDATE users
        SET email_verified = TRUE,
            email_verified_at = COALESCE(email_verified_at, CURRENT_TIMESTAMP)
        WHERE id BETWEEN 1 AND 7;
    END IF;
END $$;

SELECT setval(
    pg_get_serial_sequence('users', 'id'),
    GREATEST(COALESCE((SELECT MAX(id) FROM users), 1), 1)
);

-- -----------------------------------------------------------------------------
-- 3. Development User Profiles
-- -----------------------------------------------------------------------------
INSERT INTO user_profiles (user_id, phone, country, address, created_at, updated_at)
VALUES
    (1, '+94 77 123 4567', 'Sri Lanka', 'Haputale Viewpoint Road, Haputale', '2024-01-10 09:00:00+00', CURRENT_TIMESTAMP),
    (2, '+94 71 889 2234', 'Sri Lanka', 'Temple Road, Bandarawela', '2024-03-15 10:30:00+00', CURRENT_TIMESTAMP),
    (3, '+94 72 334 5567', 'Sri Lanka', 'Main Street, Haputale', '2024-04-01 11:00:00+00', CURRENT_TIMESTAMP),
    (4, '+44 7911 123456', 'United Kingdom', '14 Kensington Crescent, London', '2024-05-12 14:20:00+00', CURRENT_TIMESTAMP),
    (5, '+94 77 555 9812', 'Sri Lanka', 'Flower Road, Colombo 07', '2024-06-02 08:15:00+00', CURRENT_TIMESTAMP),
    (6, '+82 10 2456 7890', 'South Korea', 'Gangnam-gu, Seoul', '2024-06-18 12:45:00+00', CURRENT_TIMESTAMP),
    (7, '+44 7700 900123', 'United Kingdom', '28 Richmond Hill, Surrey', '2024-06-20 10:00:00+00', CURRENT_TIMESTAMP)
ON CONFLICT (user_id) DO NOTHING;

SELECT setval(
    pg_get_serial_sequence('user_profiles', 'id'),
    GREATEST(COALESCE((SELECT MAX(id) FROM user_profiles), 1), 1)
);

-- -----------------------------------------------------------------------------
-- 4. Reconciled Sample Bookings (historical + active current stay for dev testing)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'bookings'
          AND column_name = 'booked_price_per_night'
    ) THEN
        INSERT INTO bookings (
            id, reference, room_id, user_id, guest_name, guest_email, guest_phone,
            guest_count, check_in, check_out, booked_price_per_night, total_amount, status, notes
        )
        VALUES
            (1, 'TZ-1045', 1, 7, 'Oliver James', 'oliver@example.com', '+44 7700 900123', 1, '2026-06-21', '2026-06-23', 38000.00, 76000.00, 'completed', 'Standard booking'),
            (2, 'TZ-1046', 3, 6, 'Sofia Chen', 'sofia@email.com', '+82 10 2456 7890', 1, '2026-06-23', '2026-06-26', 42000.00, 126000.00, 'confirmed', 'Airport pickup scheduled'),
            (3, 'TZ-1047', 1, 5, 'Nimal Perera', 'nimal@email.com', '+94 77 555 9812', 1, '2026-06-24', '2026-06-25', 38000.00, 38000.00, 'confirmed', 'Early breakfast request'),
            (4, 'TZ-1048', 2, 4, 'Amelia Hart', 'amelia@example.com', '+44 7911 123456', 2, '2026-06-24', '2026-06-27', 45000.00, 135000.00, 'pending', 'Late check-in requested'),
            (5, 'TZ-1049', 1, 4, 'Amelia Hart', 'amelia@example.com', '+44 7911 123456', 2, CURRENT_DATE, CURRENT_DATE + 3, 38000.00, 114000.00, 'checked_in', 'Active stay for in-room dining verification')
        ON CONFLICT DO NOTHING;
    ELSIF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'bookings'
          AND column_name = 'user_id'
    ) THEN
        INSERT INTO bookings (
            id, reference, room_id, user_id, guest_name, guest_email, guest_phone,
            guest_count, check_in, check_out, total_amount, status, notes
        )
        VALUES
            (1, 'TZ-1045', 1, 7, 'Oliver James', 'oliver@example.com', '+44 7700 900123', 1, '2026-06-21', '2026-06-23', 76000.00, 'completed', 'Standard booking'),
            (2, 'TZ-1046', 3, 6, 'Sofia Chen', 'sofia@email.com', '+82 10 2456 7890', 1, '2026-06-23', '2026-06-26', 126000.00, 'confirmed', 'Airport pickup scheduled'),
            (3, 'TZ-1047', 1, 5, 'Nimal Perera', 'nimal@email.com', '+94 77 555 9812', 1, '2026-06-24', '2026-06-25', 38000.00, 'confirmed', 'Early breakfast request'),
            (4, 'TZ-1048', 2, 4, 'Amelia Hart', 'amelia@example.com', '+44 7911 123456', 2, '2026-06-24', '2026-06-27', 135000.00, 'pending', 'Late check-in requested')
        ON CONFLICT DO NOTHING;
    ELSE
        INSERT INTO bookings (
            id, reference, room_id, guest_name, guest_email, guest_phone,
            guest_count, check_in, check_out, total_amount, status, notes
        )
        VALUES
            (1, 'TZ-1045', 1, 'Oliver James', 'oliver@example.com', '+44 7700 900123', 1, '2026-06-21', '2026-06-23', 76000.00, 'completed', 'Standard booking'),
            (2, 'TZ-1046', 3, 'Sofia Chen', 'sofia@email.com', '+82 10 2456 7890', 1, '2026-06-23', '2026-06-26', 126000.00, 'confirmed', 'Airport pickup scheduled'),
            (3, 'TZ-1047', 1, 'Nimal Perera', 'nimal@email.com', '+94 77 555 9812', 1, '2026-06-24', '2026-06-25', 38000.00, 'confirmed', 'Early breakfast request'),
            (4, 'TZ-1048', 2, 'Amelia Hart', 'amelia@example.com', '+44 7911 123456', 2, '2026-06-24', '2026-06-27', 135000.00, 'pending', 'Late check-in requested')
        ON CONFLICT DO NOTHING;
    END IF;
END $$;

SELECT setval(
    pg_get_serial_sequence('bookings', 'id'),
    GREATEST(COALESCE((SELECT MAX(id) FROM bookings), 1), 1)
);

-- Advance booking_reference_seq past seeded TZ-NNNN references without lowering it
DO $$
DECLARE
    max_ref_num BIGINT;
    seq_last BIGINT;
    seq_called BOOLEAN;
    target_val BIGINT;
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind = 'S'
          AND n.nspname = 'public'
          AND c.relname = 'booking_reference_seq'
    ) THEN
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
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 5. Default Draft About Us Record
-- -----------------------------------------------------------------------------
INSERT INTO about_content (id, title, intro, content, status, updated_by)
VALUES
    (
        1,
        'About Us',
        'A quiet boutique retreat in the hills of Haputale.',
        'Draft content — pending review and resort approval before publication.',
        'draft',
        1
    )
ON CONFLICT (id) DO NOTHING;

SELECT setval(
    pg_get_serial_sequence('about_content', 'id'),
    GREATEST(COALESCE((SELECT MAX(id) FROM about_content), 1), 1)
);

COMMIT;
