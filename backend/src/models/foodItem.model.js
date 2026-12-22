const db = require('../../config/db');
const { escapeLikePattern } = require('../../validators/commonValidator');

function formatFoodItem(row) {
  if (!row) return null;

  return {
    item_id: row.item_id,
    category_id: row.category_id,
    name: row.name,
    subtitle: row.subtitle,
    description: row.description,
    price: row.price !== null && row.price !== undefined ? parseFloat(row.price) : 0,
    prep_time_minutes: row.prep_time_minutes,
    image_url: row.image_url,
    is_available: row.is_available,
    is_special: row.is_special,
    special_badge: row.special_badge,
    special_start_at: row.special_start_at,
    special_end_at: row.special_end_at,
    ingredients: Array.isArray(row.ingredients) ? row.ingredients : [],
    created_at: row.created_at,
    updated_at: row.updated_at,
    category_name: row.category_name,
    category_slug: row.category_slug,
    category: row.category_id
      ? {
          category_id: row.category_id,
          name: row.category_name,
          slug: row.category_slug,
          description: row.category_description || null,
          display_order: row.category_display_order,
          is_active: row.category_is_active,
        }
      : null,
  };
}

const SELECT_ITEM_WITH_CATEGORY = `
  SELECT
    fi.item_id,
    fi.category_id,
    fi.name,
    fi.subtitle,
    fi.description,
    fi.price,
    fi.prep_time_minutes,
    fi.image_url,
    fi.is_available,
    fi.is_special,
    fi.special_badge,
    fi.special_start_at,
    fi.special_end_at,
    fi.ingredients,
    fi.created_at,
    fi.updated_at,
    fc.name AS category_name,
    fc.slug AS category_slug,
    fc.description AS category_description,
    fc.display_order AS category_display_order,
    fc.is_active AS category_is_active
  FROM food_items fi
  JOIN food_categories fc ON fi.category_id = fc.category_id
`;

/**
 * Food Item Model
 * Handles data access and admin CRUD operations for food_items joined with food_categories.
 */
class FoodItemModel {
  static async findAll({
    categoryId,
    categorySlug,
    available = 'true',
    search,
    includeInactiveCategories = false,
    onlySpecials = false,
    pagination = null,
  } = {}) {
    const conditions = [];
    const params = [];

    if (!includeInactiveCategories) {
      conditions.push('fc.is_active = TRUE');
    }

    if (categoryId !== undefined && categoryId !== null) {
      params.push(categoryId);
      conditions.push(`fi.category_id = $${params.length}`);
    }

    if (categorySlug) {
      params.push(categorySlug.toLowerCase());
      conditions.push(`LOWER(fc.slug) = $${params.length}`);
    }

    if (available === 'true') {
      conditions.push('fi.is_available = TRUE');
    } else if (available === 'false') {
      conditions.push('fi.is_available = FALSE');
    }

    if (onlySpecials) {
      conditions.push('fi.is_special = TRUE');
    }

    if (search && search.trim().length > 0) {
      const escaped = escapeLikePattern(search.trim());
      params.push(`%${escaped}%`);
      const idx = params.length;
      conditions.push(`(
        fi.name ILIKE $${idx} ESCAPE '\\'
        OR COALESCE(fi.subtitle, '') ILIKE $${idx} ESCAPE '\\'
        OR fi.description ILIKE $${idx} ESCAPE '\\'
      )`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    if (pagination) {
      const countRes = await db.query(
        `SELECT COUNT(*)::int AS total
         FROM food_items fi
         JOIN food_categories fc ON fi.category_id = fc.category_id
         ${whereClause};`,
        params
      );
      const total = countRes.rows[0]?.total || 0;
      const offset = (pagination.page - 1) * pagination.limit;
      const dataParams = [...params, pagination.limit, offset];
      const { rows } = await db.query(
        `${SELECT_ITEM_WITH_CATEGORY}
         ${whereClause}
         ORDER BY fc.display_order ASC, fi.name ASC, fi.item_id ASC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2};`,
        dataParams
      );
      return {
        items: rows.map(formatFoodItem),
        total,
        page: pagination.page,
        limit: pagination.limit,
        totalPages: Math.max(1, Math.ceil(total / pagination.limit)),
      };
    }

    const { rows } = await db.query(
      `${SELECT_ITEM_WITH_CATEGORY}
       ${whereClause}
       ORDER BY fc.display_order ASC, fi.name ASC, fi.item_id ASC;`,
      params
    );
    return rows.map(formatFoodItem);
  }

  static async findById(itemId, { includeInactiveCategories = false } = {}) {
    const queryText = `
      ${SELECT_ITEM_WITH_CATEGORY}
      WHERE fi.item_id = $1
      ${includeInactiveCategories ? '' : 'AND fc.is_active = TRUE'};
    `;

    const { rows } = await db.query(queryText, [itemId]);
    return rows.length > 0 ? formatFoodItem(rows[0]) : null;
  }

  static async findDailySpecials({ categoryId, categorySlug } = {}) {
    let queryText = `
      ${SELECT_ITEM_WITH_CATEGORY}
      WHERE fi.is_special = TRUE
        AND fi.is_available = TRUE
        AND fc.is_active = TRUE
        AND (fi.special_start_at IS NULL OR fi.special_start_at <= CURRENT_TIMESTAMP)
        AND (fi.special_end_at IS NULL OR fi.special_end_at >= CURRENT_TIMESTAMP)
    `;

    const params = [];

    if (categoryId !== undefined && categoryId !== null) {
      params.push(categoryId);
      queryText += ` AND fi.category_id = $${params.length}`;
    }

    if (categorySlug) {
      params.push(categorySlug.toLowerCase());
      queryText += ` AND LOWER(fc.slug) = $${params.length}`;
    }

    queryText += ' ORDER BY fc.display_order ASC, fi.name ASC, fi.item_id ASC;';

    const { rows } = await db.query(queryText, params);
    return rows.map(formatFoodItem);
  }

  static async create({
    category_id,
    name,
    subtitle = null,
    description,
    price,
    prep_time_minutes = 20,
    image_url,
    is_available = true,
    is_special = false,
    special_badge = null,
    special_start_at = null,
    special_end_at = null,
    ingredients = [],
  }) {
    const { rows } = await db.query(
      `INSERT INTO food_items (
         category_id, name, subtitle, description, price, prep_time_minutes,
         image_url, is_available, is_special, special_badge,
         special_start_at, special_end_at, ingredients
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING item_id;`,
      [
        Number(category_id),
        String(name).trim(),
        subtitle ? String(subtitle).trim() : null,
        String(description).trim(),
        Number(price).toFixed(2),
        Number(prep_time_minutes) || 20,
        String(image_url).trim(),
        Boolean(is_available),
        Boolean(is_special),
        special_badge ? String(special_badge).trim() : null,
        special_start_at || null,
        special_end_at || null,
        Array.isArray(ingredients) ? ingredients.map((s) => String(s).trim()).filter(Boolean) : [],
      ]
    );
    return this.findById(rows[0].item_id, { includeInactiveCategories: true });
  }

  static async update(itemId, fields) {
    const allowed = [
      'category_id',
      'name',
      'subtitle',
      'description',
      'price',
      'prep_time_minutes',
      'image_url',
      'is_available',
      'is_special',
      'special_badge',
      'special_start_at',
      'special_end_at',
      'ingredients',
    ];

    const updates = [];
    const params = [];
    let idx = 1;

    for (const key of allowed) {
      if (fields[key] === undefined) continue;
      let val = fields[key];
      if (key === 'category_id' || key === 'prep_time_minutes') {
        val = Number(val);
      } else if (key === 'price') {
        val = Number(val).toFixed(2);
      } else if (key === 'is_available' || key === 'is_special') {
        val = Boolean(val);
      } else if (key === 'ingredients') {
        val = Array.isArray(val) ? val.map((s) => String(s).trim()).filter(Boolean) : [];
      } else if (key === 'subtitle' || key === 'special_badge' || key === 'special_start_at' || key === 'special_end_at') {
        val = val === null || String(val).trim() === '' ? null : String(val).trim();
      } else if (typeof val === 'string') {
        val = val.trim();
      }
      updates.push(`${key} = $${idx++}`);
      params.push(val);
    }

    if (updates.length === 0) {
      return this.findById(itemId, { includeInactiveCategories: true });
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(itemId);

    const { rows } = await db.query(
      `UPDATE food_items
       SET ${updates.join(', ')}
       WHERE item_id = $${idx}
       RETURNING item_id;`,
      params
    );

    if (rows.length === 0) return null;
    return this.findById(rows[0].item_id, { includeInactiveCategories: true });
  }

  static async updateAvailability(itemId, isAvailable) {
    const { rows } = await db.query(
      `UPDATE food_items
       SET is_available = $1, updated_at = CURRENT_TIMESTAMP
       WHERE item_id = $2
       RETURNING item_id;`,
      [Boolean(isAvailable), itemId]
    );
    if (rows.length === 0) return null;
    return this.findById(rows[0].item_id, { includeInactiveCategories: true });
  }
}

module.exports = FoodItemModel;
