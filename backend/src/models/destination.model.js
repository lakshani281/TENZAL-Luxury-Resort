const db = require('../../config/db');
const { escapeLikePattern } = require('../../validators/commonValidator');

const SELECT_DESTINATION_WITH_CATEGORY = `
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
`;

function formatDestination(row) {
  if (!row) return null;
  return {
    ...row,
    latitude: row.latitude !== null && row.latitude !== undefined ? parseFloat(row.latitude) : null,
    longitude: row.longitude !== null && row.longitude !== undefined ? parseFloat(row.longitude) : null,
  };
}

class DestinationModel {
  static async findAll({ categoryId, categoryName, search, includeInactive = false, pagination = null } = {}) {
    const conditions = [];
    const params = [];

    if (!includeInactive) {
      conditions.push('d.is_active = TRUE');
    }

    if (categoryId !== undefined && categoryId !== null) {
      params.push(categoryId);
      conditions.push(`d.category_id = $${params.length}`);
    }

    if (categoryName && categoryName.trim().length > 0 && categoryName.trim().toLowerCase() !== 'all') {
      params.push(categoryName.trim());
      conditions.push(`LOWER(dc.name) = LOWER($${params.length})`);
    }

    if (search && search.trim().length > 0) {
      const escaped = escapeLikePattern(search.trim());
      params.push(`%${escaped}%`);
      const idx = params.length;
      conditions.push(`(
        d.name ILIKE $${idx} ESCAPE '\\'
        OR d.location ILIKE $${idx} ESCAPE '\\'
        OR d.description ILIKE $${idx} ESCAPE '\\'
        OR dc.name ILIKE $${idx} ESCAPE '\\'
      )`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    if (pagination) {
      const countRes = await db.query(
        `SELECT COUNT(*)::int AS total
         FROM destinations d
         JOIN destination_categories dc ON d.category_id = dc.category_id
         ${whereClause};`,
        params
      );
      const total = countRes.rows[0]?.total || 0;
      const offset = (pagination.page - 1) * pagination.limit;
      const { rows } = await db.query(
        `${SELECT_DESTINATION_WITH_CATEGORY}
         ${whereClause}
         ORDER BY d.name ASC, d.destination_id ASC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2};`,
        [...params, pagination.limit, offset]
      );
      return {
        items: rows.map(formatDestination),
        total,
        page: pagination.page,
        limit: pagination.limit,
        totalPages: Math.max(1, Math.ceil(total / pagination.limit)),
      };
    }

    const { rows } = await db.query(
      `${SELECT_DESTINATION_WITH_CATEGORY}
       ${whereClause}
       ORDER BY d.name ASC, d.destination_id ASC;`,
      params
    );
    return rows.map(formatDestination);
  }

  static async findById(destinationId, { includeInactive = false } = {}) {
    const queryText = `
      ${SELECT_DESTINATION_WITH_CATEGORY}
      WHERE d.destination_id = $1
        ${includeInactive ? '' : 'AND d.is_active = TRUE'};
    `;
    const { rows } = await db.query(queryText, [destinationId]);
    return rows.length > 0 ? formatDestination(rows[0]) : null;
  }

  static async findAllCategories() {
    const { rows } = await db.query(`
      SELECT
        dc.category_id,
        dc.name,
        dc.created_at,
        COALESCE(c.dest_count, 0)::int AS destination_count
      FROM destination_categories dc
      LEFT JOIN (
        SELECT category_id, COUNT(*)::int AS dest_count
        FROM destinations
        WHERE is_active = TRUE
        GROUP BY category_id
      ) c ON c.category_id = dc.category_id
      ORDER BY dc.name ASC;
    `);
    return rows;
  }

  static async createCategory(name) {
    const { rows } = await db.query(
      'INSERT INTO destination_categories (name) VALUES ($1) RETURNING *;',
      [String(name).trim()]
    );
    return rows[0];
  }

  static async create({ name, category_id, location, description, image_url, latitude, longitude, is_active = true }) {
    const { rows } = await db.query(
      `INSERT INTO destinations (name, category_id, location, description, image_url, latitude, longitude, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING destination_id;`,
      [
        String(name).trim(),
        Number(category_id),
        String(location).trim(),
        String(description).trim(),
        String(image_url).trim(),
        Number(latitude),
        Number(longitude),
        Boolean(is_active),
      ]
    );
    return this.findById(rows[0].destination_id, { includeInactive: true });
  }

  static async update(destinationId, fields) {
    const allowed = ['name', 'category_id', 'location', 'description', 'image_url', 'latitude', 'longitude', 'is_active'];
    const updates = [];
    const params = [];
    let idx = 1;

    for (const key of allowed) {
      if (fields[key] === undefined) continue;
      let val = fields[key];
      if (key === 'category_id' || key === 'latitude' || key === 'longitude') val = Number(val);
      else if (key === 'is_active') val = Boolean(val);
      else if (typeof val === 'string') val = val.trim();
      updates.push(`${key} = $${idx++}`);
      params.push(val);
    }

    if (updates.length === 0) {
      return this.findById(destinationId, { includeInactive: true });
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(destinationId);

    const { rows } = await db.query(
      `UPDATE destinations
       SET ${updates.join(', ')}
       WHERE destination_id = $${idx}
       RETURNING destination_id;`,
      params
    );
    if (rows.length === 0) return null;
    return this.findById(rows[0].destination_id, { includeInactive: true });
  }

  static async updateStatus(destinationId, isActive) {
    const { rows } = await db.query(
      `UPDATE destinations
       SET is_active = $1, updated_at = CURRENT_TIMESTAMP
       WHERE destination_id = $2
       RETURNING destination_id;`,
      [Boolean(isActive), destinationId]
    );
    if (rows.length === 0) return null;
    return this.findById(rows[0].destination_id, { includeInactive: true });
  }
}

module.exports = DestinationModel;
