
const db = require('../../config/db');

/**
 * Destination Model
 * Handles data access operations for destinations and destination_categories.
 */
class DestinationModel {
  /**
   * Find all active destinations.
   * Supports category filtering and keyword search.
   *
   * @param {Object} options
   * @param {number} [options.categoryId]
   * @param {string} [options.search]
   * @returns {Promise<Array>}
   */
  static async findAll({ categoryId, search } = {}) {
    let queryText = `
      SELECT
        d.destination_id,
        d.name,
        d.category_id,
        d.location,
        d.description,
        d.image_url,
        d.latitude,
        d.longitude,
        d.is_active,
        d.created_at,
        d.updated_at,
        dc.name AS category_name
      FROM destinations d
      JOIN destination_categories dc
        ON d.category_id = dc.category_id
      WHERE d.is_active = TRUE
    `;

    const params = [];

    if (categoryId !== undefined && categoryId !== null) {
      params.push(categoryId);
      queryText += ` AND d.category_id = $${params.length}`;
    }

    if (search && search.trim().length > 0) {
      params.push(`%${search.trim()}%`);
      queryText += ` AND (
        d.name ILIKE $${params.length}
        OR d.location ILIKE $${params.length}
        OR d.description ILIKE $${params.length}
      )`;
    }

    queryText += `
      ORDER BY d.name ASC, d.destination_id ASC;
    `;

    const { rows } = await db.query(queryText, params);
    return rows;
  }

  /**
   * Find a single active destination by ID.
   *
   * @param {number} destinationId
   * @returns {Promise<Object|null>}
   */
  static async findById(destinationId) {
    const queryText = `
      SELECT
        d.destination_id,
        d.name,
        d.category_id,
        d.location,
        d.description,
        d.image_url,
        d.latitude,
        d.longitude,
        d.is_active,
        d.created_at,
        d.updated_at,
        dc.name AS category_name
      FROM destinations d
      JOIN destination_categories dc
        ON d.category_id = dc.category_id
      WHERE d.destination_id = $1
        AND d.is_active = TRUE;
    `;

    const { rows } = await db.query(queryText, [destinationId]);
    return rows.length > 0 ? rows[0] : null;
  }

  /**
   * Find all active destination categories.
   *
   * @returns {Promise<Array>}
   */
  static async findAllCategories() {
    const queryText = `
      SELECT
        category_id,
        name,
        created_at
      FROM destination_categories
      ORDER BY name ASC;
    `;

    const { rows } = await db.query(queryText);
    return rows;
  }
}

module.exports = DestinationModel;
