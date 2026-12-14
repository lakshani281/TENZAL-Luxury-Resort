-- =============================================================================
-- TENZAL Luxury Resort - Deterministic & Idempotent Food Menu Seed
-- File: backend/database/002_seed_food_menu.sql
-- =============================================================================
-- Prerequisites:
--   backend/src/database/migrations/001_create_food_ordering_tables.sql
--
-- Guarantees:
--   - Deterministic IDs, slugs, and ordering.
--   - Idempotent: re-running never creates duplicate categories or items.
--   - Non-destructive: uses ON CONFLICT DO NOTHING and existence guards so
--     administrator-edited menu names, prices, descriptions, or availability
--     flags are never overwritten on subsequent runs.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Seed Food Categories (5 resort dining categories)
-- -----------------------------------------------------------------------------
INSERT INTO food_categories (category_id, name, slug, description, display_order, is_active)
VALUES
    (1, 'Breakfast', 'breakfast', 'Artisan highland morning dishes, fresh tropical bowls, and Ceylon tea pairings', 1, TRUE),
    (2, 'Lunch', 'lunch', 'Midday estate plates, wood-fired flatbreads, and fresh coastal selections', 2, TRUE),
    (3, 'Dinner', 'dinner', 'Elevated evening fine dining, heirloom Sri Lankan curries, and reserve cuts', 3, TRUE),
    (4, 'Drinks', 'drinks', 'Single-estate Haputale teas, botanical tonics, cold brews, and tropical elixirs', 4, TRUE),
    (5, 'Desserts', 'desserts', 'Highland patisserie creations, tropical fruit pavlovas, and warm artisan sweets', 5, TRUE)
ON CONFLICT DO NOTHING;

SELECT setval(
    pg_get_serial_sequence('food_categories', 'category_id'),
    GREATEST(COALESCE((SELECT MAX(category_id) FROM food_categories), 1), 1)
);

-- -----------------------------------------------------------------------------
-- 2. Seed Food Items (15 resort dishes mapped deterministically via category slug)
--    Guards both item_id and (category_id, LOWER(name)) so existing or
--    administrator-edited rows are preserved untouched.
-- -----------------------------------------------------------------------------
WITH seed_items (
    item_id,
    category_slug,
    name,
    subtitle,
    description,
    price,
    prep_time_minutes,
    image_url,
    is_available,
    is_special,
    special_badge,
    special_start_at,
    special_end_at,
    ingredients
) AS (
    VALUES
        -- Breakfast (items 1-3)
        (
            1,
            'breakfast',
            'Tenzal Tropical Acai Bowl',
            'Organic berries, toasted coconut & Haputale honey',
            'Organic acai puree blended with highland strawberries, topped with chia seeds, toasted coconut flakes, and raw Haputale forest honey.',
            4200.00::NUMERIC(10,2),
            12,
            'https://images.unsplash.com/photo-1590301157890-4810ed352733?q=80&w=800&auto=format&fit=crop',
            TRUE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Organic Acai Puree', 'Highland Strawberries', 'Chia Seeds', 'Toasted Coconut', 'Wild Forest Honey']::TEXT[]
        ),
        (
            2,
            'breakfast',
            'Brioche French Toast',
            'Kithul treacle glaze, caramelized banana & vanilla mascarpone',
            'Thick-cut house-baked brioche soaked in Ceylon cinnamon custard, griddled golden and finished with pure kithul treacle and whipped mascarpone.',
            4800.00::NUMERIC(10,2),
            15,
            'https://images.unsplash.com/photo-1484723091739-30a097e8f929?q=80&w=800&auto=format&fit=crop',
            TRUE,
            TRUE,
            'Morning Favorite',
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['House Brioche', 'Ceylon Cinnamon', 'Kithul Treacle', 'Organic Banana', 'Vanilla Mascarpone']::TEXT[]
        ),
        (
            3,
            'breakfast',
            'Avocado Tartine Crisp',
            'Artisan sourdough, poached farm egg & roasted dukkah',
            'Toasted country sourdough layered with smashed Hass avocado, free-range poached egg, microgreens, and toasted spice dukkah.',
            4500.00::NUMERIC(10,2),
            10,
            'https://images.unsplash.com/photo-1525351484163-7529414344d8?q=80&w=800&auto=format&fit=crop',
            FALSE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Hass Avocado', 'Country Sourdough', 'Free-Range Egg', 'Roasted Seed Dukkah', 'Chili Flakes']::TEXT[]
        ),

        -- Lunch (items 4-6)
        (
            4,
            'lunch',
            'Highland Herb Crusted Barramundi',
            'Roasted fennel puree, heirloom greens & lime butter',
            'Pan-seared barramundi fillet coated in fresh estate herbs, served over velvety fennel puree with warm citrus beurre blanc.',
            6800.00::NUMERIC(10,2),
            22,
            'https://images.unsplash.com/photo-1467003909585-2f8a72700288?q=80&w=800&auto=format&fit=crop',
            TRUE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Barramundi Fillet', 'Estate Thyme & Dill', 'Roasted Fennel', 'Heirloom Greens', 'Ceylon Lime Butter']::TEXT[]
        ),
        (
            5,
            'lunch',
            'Wood-Fired Smoked Duck Flatbread',
            'Caramelized red onion, goat cheese & wild arugula',
            'Crisp stone-baked flatbread topped with tea-smoked duck breast, sweet red onion marmalade, creamy local goat cheese, and peppery arugula.',
            5400.00::NUMERIC(10,2),
            18,
            'https://images.unsplash.com/photo-1513104890138-7c749659a591?q=80&w=800&auto=format&fit=crop',
            TRUE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Tea-Smoked Duck', 'Artisan Flatbread', 'Local Goat Cheese', 'Red Onion Marmalade', 'Wild Arugula']::TEXT[]
        ),
        (
            6,
            'lunch',
            'Ceylon Spiced Black Pork Curry',
            'Roasted dark spice blend, heirloom red rice & pol sambol',
            'Slow-braised highland pork simmered in hand-roasted goraka and black peppercorn masala, accompanied by steamed heirloom red rice and fresh coconut sambol.',
            5200.00::NUMERIC(10,2),
            25,
            'https://images.unsplash.com/photo-1585937421612-70a008356fbe?q=80&w=800&auto=format&fit=crop',
            TRUE,
            TRUE,
            'Estate Classic',
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Slow-Braised Pork', 'Roasted Ceylon Black Curry', 'Goraka', 'Heirloom Red Rice', 'Fresh Pol Sambol']::TEXT[]
        ),

        -- Dinner (items 7-9)
        (
            7,
            'dinner',
            'Ceylon Spiced Rock Lobster',
            'Wild garlic butter & lemongrass emulsion',
            'Fresh southern ocean rock lobster poached in wild highland garlic butter with lemongrass essence, served alongside organic baby greens and saffron rice.',
            16500.00::NUMERIC(10,2),
            25,
            'https://images.unsplash.com/photo-1533777857889-4be7c70b33f7?q=80&w=800&auto=format&fit=crop',
            TRUE,
            TRUE,
            'Chef''s Signature',
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Southern Coast Rock Lobster', 'Wild Highland Garlic', 'Lemongrass Butter', 'Organic Baby Greens', 'Saffron Rice']::TEXT[]
        ),
        (
            8,
            'dinner',
            'Seared Angus Tenderloin',
            'Black pepper jus, truffle potato mousseline & baby carrots',
            'Prime grass-fed beef tenderloin seared to order and glazed with Tellicherry peppercorn reduction, paired with silky truffle mash and honey-glazed carrots.',
            12800.00::NUMERIC(10,2),
            28,
            'https://images.unsplash.com/photo-1544025162-d76694265947?q=80&w=800&auto=format&fit=crop',
            TRUE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Angus Beef Tenderloin', 'Black Peppercorn Jus', 'Truffle Potato Mousseline', 'Glazed Baby Carrots']::TEXT[]
        ),
        (
            9,
            'dinner',
            'Seafood Nasi Goreng',
            'Wok-tossed jasmine rice, tiger prawns, calamari & crispy egg',
            'Fragrant spiced fried rice tossed with sustainably caught tiger prawns, tender calamari, sweet soy glaze, prawn crackers, and a golden fried egg.',
            6400.00::NUMERIC(10,2),
            20,
            'https://images.unsplash.com/photo-1512058564366-18510be2db19?q=80&w=800&auto=format&fit=crop',
            TRUE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Tiger Prawns', 'Fresh Calamari', 'Jasmine Rice', 'Sweet Soy Sambal', 'Free-Range Egg']::TEXT[]
        ),

        -- Drinks (items 10-12)
        (
            10,
            'drinks',
            'Dambatenne Silver Tips Estate Pot',
            'Hand-plucked single-estate white tea service',
            'Rare hand-harvested Haputale Silver Tips white tea steeped tableside with spring water, delivering delicate floral honey notes.',
            2400.00::NUMERIC(10,2),
            8,
            'https://images.unsplash.com/photo-1544787219-7f47ccb76574?q=80&w=800&auto=format&fit=crop',
            TRUE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Dambatenne Silver Tips', 'Haputale Spring Water']::TEXT[]
        ),
        (
            11,
            'drinks',
            'Uva Passion & Ginger Cooler',
            'Fresh highland passion fruit, pressed ginger & mint tonic',
            'Chilled infusion of tart Uva valley passion fruit, freshly cold-pressed ginger root, lime zest, and sparkling botanical tonic.',
            1950.00::NUMERIC(10,2),
            6,
            'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?q=80&w=800&auto=format&fit=crop',
            TRUE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Uva Passion Fruit', 'Fresh Ginger Root', 'Garden Mint', 'Sparkling Tonic']::TEXT[]
        ),
        (
            12,
            'drinks',
            'Highland Cold Brew Espresso Tonic',
            'Single-origin Sri Lankan Arabica over botanical ice',
            'Eighteen-hour slow-extracted hill-country Arabica cold brew layered over chilled quinine tonic and expressed orange peel.',
            2200.00::NUMERIC(10,2),
            6,
            'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?q=80&w=800&auto=format&fit=crop',
            TRUE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Single-Origin Arabica', 'Botanical Tonic Water', 'Orange Peel']::TEXT[]
        ),

        -- Desserts (items 13-15)
        (
            13,
            'desserts',
            'Passion Fruit Cloud Pavlova',
            'Crisp meringue nest, chantilly cream & tangy curd',
            'Light baked meringue filled with Madagascar vanilla chantilly, tropical passion fruit curd, and fresh highland berry coulis.',
            3200.00::NUMERIC(10,2),
            12,
            'https://images.unsplash.com/photo-1488477181946-6428a0291777?q=80&w=800&auto=format&fit=crop',
            TRUE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Baked Meringue', 'Vanilla Chantilly', 'Passion Fruit Curd', 'Highland Berries']::TEXT[]
        ),
        (
            14,
            'desserts',
            'Warm Kithul & Cardamom Watalappan',
            'Spiced coconut custard with roasted cashew praline',
            'Heritage Sri Lankan jaggery and coconut milk custard delicately scented with green cardamom and nutmeg, crowned with crisp cashew praline.',
            2900.00::NUMERIC(10,2),
            10,
            'https://images.unsplash.com/photo-1551024601-bec78aea704b?q=80&w=800&auto=format&fit=crop',
            TRUE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['Kithul Jaggery', 'Organic Coconut Milk', 'Green Cardamom', 'Roasted Cashew Praline']::TEXT[]
        ),
        (
            15,
            'desserts',
            'Ceylon Dark Chocolate Fondant',
            'Molten 70% single-origin core & vanilla bean gelato',
            'Warm baked dark chocolate cake with a flowing bittersweet center, accompanied by artisanal Madagascar vanilla bean gelato and cocoa tuile.',
            3600.00::NUMERIC(10,2),
            16,
            'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?q=80&w=800&auto=format&fit=crop',
            TRUE,
            FALSE,
            NULL::VARCHAR(50),
            NULL::TIMESTAMPTZ,
            NULL::TIMESTAMPTZ,
            ARRAY['70% Single-Origin Dark Chocolate', 'Farm Butter', 'Vanilla Bean Gelato', 'Cocoa Tuile']::TEXT[]
        )
)
INSERT INTO food_items (
    item_id,
    category_id,
    name,
    subtitle,
    description,
    price,
    prep_time_minutes,
    image_url,
    is_available,
    is_special,
    special_badge,
    special_start_at,
    special_end_at,
    ingredients
)
SELECT
    s.item_id,
    fc.category_id,
    s.name,
    s.subtitle,
    s.description,
    s.price,
    s.prep_time_minutes,
    s.image_url,
    s.is_available,
    s.is_special,
    s.special_badge,
    s.special_start_at,
    s.special_end_at,
    s.ingredients
FROM seed_items s
JOIN food_categories fc ON fc.slug = s.category_slug
WHERE NOT EXISTS (
    SELECT 1
    FROM food_items fi
    WHERE fi.item_id = s.item_id
       OR (fi.category_id = fc.category_id AND LOWER(fi.name) = LOWER(s.name))
)
ON CONFLICT (item_id) DO NOTHING;

SELECT setval(
    pg_get_serial_sequence('food_items', 'item_id'),
    GREATEST(COALESCE((SELECT MAX(item_id) FROM food_items), 1), 1)
);

COMMIT;
