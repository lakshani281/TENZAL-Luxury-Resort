-- =============================================================================
-- TENZAL Luxury Resort - Destination Discovery Catalog Seed (Idempotent)
-- =============================================================================
-- Safe for development, staging, and initial production catalog setup.
-- Never overwrites existing admin-modified categories or destinations.
-- =============================================================================

BEGIN;

INSERT INTO destination_categories (category_id, name)
VALUES
    (1, 'Nature'),
    (2, 'Viewpoints'),
    (3, 'Heritage'),
    (4, 'Waterfalls'),
    (5, 'Tea Estates')
ON CONFLICT (name) DO NOTHING;

SELECT setval(
    pg_get_serial_sequence('destination_categories', 'category_id'),
    GREATEST(
        COALESCE((SELECT MAX(category_id) FROM destination_categories), 1),
        (SELECT last_value FROM destination_categories_category_id_seq)
    ),
    TRUE
);

WITH seed_destinations (name, category_name, location, description, image_url, latitude, longitude) AS (
    VALUES
        (
            'Lipton''s Seat',
            'Viewpoints',
            'Dambatenne, Haputale',
            'A breathtaking misty summit viewpoint overlooking five Sri Lankan provinces and endless emerald tea hills, where Sir Thomas Lipton once surveyed his historic estates at sunrise.',
            'https://images.unsplash.com/photo-1589308078059-be1415eab4c3?auto=format&fit=crop&w=1000&q=80',
            6.7805000,
            81.0155000
        ),
        (
            'Diyaluma Falls',
            'Waterfalls',
            'Koslanda, Badulla',
            'Sri Lanka''s second highest waterfall, cascading 220 meters down dramatic highland cliffs with natural infinity rock pools perched along the upper tier.',
            'https://images.unsplash.com/photo-1432405972618-c60b0225b8f9?auto=format&fit=crop&w=1000&q=80',
            6.7330000,
            81.0314000
        ),
        (
            'Adisham Bungalow',
            'Heritage',
            'Haputale, Uva Province',
            'A serene Tudor-style stone country house built in 1931 amidst tranquil cypress gardens and cloud-forest orchards, now preserved as St. Benedict''s Monastery.',
            'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1000&q=80',
            6.7740000,
            80.9310000
        ),
        (
            'Bambarakanda Falls',
            'Waterfalls',
            'Kalupahana, Haputale',
            'Standing at 263 meters, Bambarakanda is the tallest waterfall in Sri Lanka, framed by fragrant pine forests and cool mountain streams.',
            'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1000&q=80',
            6.7731000,
            80.8312000
        ),
        (
            'Dambatenne Tea Factory',
            'Tea Estates',
            'Dambatenne, Haputale',
            'Built in 1890 by Sir Thomas Lipton, this living heritage factory offers guided tastings and an authentic look at traditional highland Ceylon tea crafting.',
            'https://images.unsplash.com/photo-1564890369478-c89ca6d9cde9?auto=format&fit=crop&w=1000&q=80',
            6.7834000,
            81.0110000
        ),
        (
            'Haputale Railway Scenic Trail',
            'Nature',
            'Haputale Ridge, Uva Province',
            'One of the world''s most scenic highland rail corridors, winding along cloud-kissed ridges, stone viaducts, and panoramic Uva Valley slopes.',
            'https://images.unsplash.com/photo-1474487548417-781cb71495f3?auto=format&fit=crop&w=1000&q=80',
            6.7658000,
            80.9596000
        )
)
INSERT INTO destinations (
    name,
    category_id,
    location,
    description,
    image_url,
    latitude,
    longitude,
    is_active
)
SELECT
    s.name,
    dc.category_id,
    s.location,
    s.description,
    s.image_url,
    s.latitude,
    s.longitude,
    TRUE
FROM seed_destinations s
JOIN destination_categories dc ON LOWER(dc.name) = LOWER(s.category_name)
WHERE NOT EXISTS (
    SELECT 1
    FROM destinations d
    WHERE LOWER(d.name) = LOWER(s.name)
);

COMMIT;
