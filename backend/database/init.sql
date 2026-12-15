-- =============================================================================
-- TENZAL Luxury Resort - Canonical Base Database Schema
-- =============================================================================
-- Purpose:
--   Production-safe base schema DDL for core resort modules:
--   - User Management & RBAC (roles, users, user_profiles)
--   - Room Booking (rooms, bookings)
--   - Resort Content (about_content)
--
-- Security Notice:
--   This schema file seeds ONLY static system roles (admin, staff, guest).
--   It intentionally does NOT create default administrator or demo accounts so
--   production deployments never boot with insecure default credentials.
--
-- Canonical Initialization Order (see backend/database/README.md):
--   1. backend/database/init.sql
--   2. backend/src/database/migrations/001_create_food_ordering_tables.sql
--   3. backend/database/migrations/003_relational_integrity.sql
--   4. backend/database/migrations/004_security_and_booking_integrity.sql
--   5. backend/database/002_seed_food_menu.sql          (optional menu catalog seed)
--   6. backend/database/seeds/dev_seed.sql              (development/test ONLY)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Roles (Static RBAC Reference Table)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO roles (id, name, description)
VALUES
    (1, 'admin', 'Full administrative access to resort operations, user management, and settings'),
    (2, 'staff', 'Authorized resort staff with access to bookings, rooms, and daily operations'),
    (3, 'guest', 'Resort customer/guest with access to personal bookings, inquiries, and profile')
ON CONFLICT (name) DO NOTHING;

SELECT setval(
    pg_get_serial_sequence('roles', 'id'),
    GREATEST(COALESCE((SELECT MAX(id) FROM roles), 1), 1)
);

-- -----------------------------------------------------------------------------
-- 2. Users
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- 3. User Profiles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_profiles (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    phone VARCHAR(50),
    country VARCHAR(100) DEFAULT 'Sri Lanka',
    address TEXT,
    avatar_url TEXT,
    date_of_birth DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- 4. Rooms
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rooms (
    id SERIAL PRIMARY KEY,
    room_number VARCHAR(10) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    type VARCHAR(50) NOT NULL DEFAULT 'Standard',
    price_per_night DECIMAL(10, 2) NOT NULL,
    capacity INTEGER NOT NULL DEFAULT 2,
    size_sqm DECIMAL(6, 1),
    amenities TEXT[],
    image_url TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'maintenance')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- 5. Bookings
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bookings (
    id SERIAL PRIMARY KEY,
    reference VARCHAR(20) NOT NULL UNIQUE,
    room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    guest_name VARCHAR(100) NOT NULL,
    guest_email VARCHAR(100),
    guest_phone VARCHAR(20),
    guest_count INTEGER NOT NULL DEFAULT 1,
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    total_amount DECIMAL(10, 2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled', 'completed')),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT check_dates CHECK (check_out > check_in)
);

-- -----------------------------------------------------------------------------
-- 6. About Content (Resort Editorial Story)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS about_content (
    id SERIAL PRIMARY KEY,
    title VARCHAR(150) NOT NULL DEFAULT 'About Us',
    intro TEXT NOT NULL DEFAULT 'A quiet boutique retreat in the hills of Haputale.',
    content TEXT NOT NULL DEFAULT 'Nestled amidst the emerald slopes of Haputale, TENZAL Luxury Boutique Resort is a tranquil sanctuary of serenity and elegance. Perched high above the clouds with panoramic vistas of the rolling Uva valley, we combine authentic Sri Lankan hospitality with refined contemporary luxury.',
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- 7. Base Performance & Integrity Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_users_email ON users(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_users_role_id ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_is_active ON users(is_active);
CREATE INDEX IF NOT EXISTS idx_user_profiles_user_id ON user_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_about_content_status ON about_content(status);

CREATE INDEX IF NOT EXISTS idx_rooms_status ON rooms(status);
CREATE INDEX IF NOT EXISTS idx_bookings_room_dates
    ON bookings(room_id, check_in, check_out)
    WHERE status NOT IN ('cancelled');
CREATE INDEX IF NOT EXISTS idx_bookings_reference ON bookings(reference);
