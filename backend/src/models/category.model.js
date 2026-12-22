const db = require('../../config/db');

function slugifyCategory(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

/**
 * Category Model
 * Handles data access & admin CRUD operations for food_categories table.
 */
class CategoryModel {
  static async findAll({ includeInactive = false } = {}) {
    let queryText = `
      SELECT
        fc.category_id,
        fc.name,
        fc.slug,
        fc.description,
        fc.display_order,
        fc.is_active,
        fc.created_at,
        fc.updated_at,
        COALESCE(ic.item_count, 0)::int AS item_count
      FROM food_categories fc
      LEFT JOIN (
        SELECT category_id, COUNT(*)::int AS item_count
        FROM food_items
        GROUP BY category_id
      ) ic ON ic.category_id = fc.category_id
    `;
    const params = [];

    if (!includeInactive) {
      params.push(true);
      queryText += ` WHERE fc.is_active = $${params.length}`;
    }

    queryText += ' ORDER BY fc.display_order ASC, fc.name ASC;';

    const { rows } = await db.query(queryText, params);
    return rows;
  }

  static async findById(categoryId) {
    const queryText = `
      SELECT
        category_id,
        name,
        slug,
        description,
        display_order,
        is_active,
        created_at,
        updated_at
      FROM food_categories
      WHERE category_id = $1;
    `;
    const { rows } = await db.query(queryText, [categoryId]);
    return rows.length > 0 ? rows[0] : null;
  }

  static async findBySlug(slug) {
    const queryText = `
      SELECT
        category_id,
        name,
        slug,
        description,
        display_order,
        is_active,
        created_at,
        updated_at
      FROM food_categories
      WHERE LOWER(slug) = LOWER($1);
    `;
    const { rows } = await db.query(queryText, [slug]);
    return rows.length > 0 ? rows[0] : null;
  }

  static async create({ name, slug, description = null, display_order = 0, is_active = true }) {
    const cleanName = String(name).trim();
    const cleanSlug = slug && String(slug).trim() ? slugifyCategory(slug) : slugifyCategory(cleanName);

    const { rows } = await db.query(
      `INSERT INTO food_categories (name, slug, description, display_order, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *;`,
      [cleanName, cleanSlug, description ? String(description).trim() : null, Number(display_order) || 0, Boolean(is_active)]
    );
    return rows[0];
  }

  static async update(categoryId, { name, slug, description, display_order, is_active }) {
    const updates = [];
    const params = [];
    let idx = 1;

    if (name !== undefined) {
      updates.push(`name = $${idx++}`);
      params.push(String(name).trim());
    }
    if (slug !== undefined) {
      updates.push(`slug = $${idx++}`);
      params.push(slugifyCategory(slug));
    }
    if (description !== undefined) {
      updates.push(`description = $${idx++}`);
      params.push(description === null || String(description).trim() === '' ? null : String(description).trim());
    }
    if (display_order !== undefined) {
      updates.push(`display_order = $${idx++}`);
      params.push(Number(display_order));
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${idx++}`);
      params.push(Boolean(is_active));
    }

    if (updates.length === 0) {
      return this.findById(categoryId);
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(categoryId);

    const { rows } = await db.query(
      `UPDATE food_categories
       SET ${updates.join(', ')}
       WHERE category_id = $${idx}
       RETURNING *;`,
      params
    );
    return rows.length > 0 ? rows[0] : null;
  }

  static async updateStatus(categoryId, isActive) {
    const { rows } = await db.query(
      `UPDATE food_categories
       SET is_active = $1, updated_at = CURRENT_TIMESTAMP
       WHERE category_id = $2
       RETURNING *;`,
      [Boolean(isActive), categoryId]
    );
    return rows.length > 0 ? rows[0] : null;
  }
}

CategoryModel.slugifyCategory = slugifyCategory;

module.exports = CategoryModel;
