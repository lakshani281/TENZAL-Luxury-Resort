
-- =============================================================================
-- Migration: 002_create_destinations_table.sql
-- Module: Destination Discovery
-- Project: TENZAL Luxury Resort
-- Description: Creates destination categories and destinations
-- =============================================================================

-- 1. Destination Categories
CREATE TABLE IF NOT EXISTS destination_categories (
    category_id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_destination_category_name
        CHECK (LENGTH(TRIM(name)) > 0)
);

-- 2. Destinations
CREATE TABLE IF NOT EXISTS destinations (
    destination_id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    category_id INT NOT NULL,
    location VARCHAR(150) NOT NULL,
    description TEXT NOT NULL,
    image_url TEXT NOT NULL,
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_destinations_category
        FOREIGN KEY (category_id)
        REFERENCES destination_categories(category_id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_destination_name
        CHECK (LENGTH(TRIM(name)) > 0),

    CONSTRAINT chk_destination_latitude
        CHECK (latitude BETWEEN -90 AND 90),

    CONSTRAINT chk_destination_longitude
        CHECK (longitude BETWEEN -180 AND 180)
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_destinations_category_id
    ON destinations(category_id);

CREATE INDEX IF NOT EXISTS idx_destinations_name
    ON destinations(name);
