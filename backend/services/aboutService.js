/**
 * About Us Content Service
 * TENZAL Luxury Resort - User Management & About Us Module | Student ID: 22CIS0274
 */

const db = require('../config/db');

const DEFAULT_PUBLISHED_ABOUT = {
  id: 1,
  title: 'About TENZAL Luxury Boutique Resort',
  intro: 'A quiet boutique retreat in the misty hills of Haputale, Sri Lanka.',
  content:
    'Nestled amidst the emerald slopes of Haputale, TENZAL Luxury Boutique Resort is a tranquil sanctuary of serenity and elegance. Perched high above the clouds with panoramic vistas of the rolling Uva valley, we combine authentic Sri Lankan hospitality with refined contemporary luxury. Every suite is thoughtfully curated with local timber furnishings, deep-soaking bathtubs, private misty balconies, and warm personalized service.',
  status: 'published',
};

/**
 * Get About Us resort editorial content.
 * Public requests only receive published content (draft content is never exposed).
 */
async function getAboutContent({ includeDraft = false } = {}) {
  const query = includeDraft
    ? `SELECT a.id, a.title, a.intro, a.content, a.status, a.updated_at,
              u.name AS updated_by_name
       FROM about_content a
       LEFT JOIN users u ON a.updated_by = u.id
       ORDER BY a.id ASC
       LIMIT 1`
    : `SELECT a.id, a.title, a.intro, a.content, a.status, a.updated_at
       FROM about_content a
       WHERE a.status = 'published'
       ORDER BY a.id ASC
       LIMIT 1`;

  const res = await db.query(query);

  if (!res.rows || res.rows.length === 0) {
    if (includeDraft) {
      return {
        ...DEFAULT_PUBLISHED_ABOUT,
        updated_at: new Date(),
      };
    }
    return {
      ...DEFAULT_PUBLISHED_ABOUT,
      updated_at: new Date(),
    };
  }

  const row = res.rows[0];
  if (!includeDraft) {
    return {
      id: row.id,
      title: row.title,
      intro: row.intro,
      content: row.content,
      status: row.status,
      updated_at: row.updated_at,
    };
  }

  return row;
}

/**
 * Update About Us content (Admin only).
 * Safely handles an empty about_content table by inserting an initial record
 * instead of silently updating 0 rows.
 */
async function updateAboutContent(userId, { title, intro, content, status }) {
  const existingRes = await db.query(
    `SELECT id, title, intro, content, status
     FROM about_content
     ORDER BY id ASC
     LIMIT 1`
  );

  const existing = existingRes.rows && existingRes.rows.length > 0 ? existingRes.rows[0] : null;
  const base = existing || DEFAULT_PUBLISHED_ABOUT;

  const newTitle = title !== undefined ? title.trim() : base.title;
  const newIntro = intro !== undefined ? intro.trim() : base.intro;
  const newContent = content !== undefined ? content.trim() : base.content;
  const newStatus = status !== undefined ? status : base.status;

  if (!existing) {
    const insertRes = await db.query(
      `INSERT INTO about_content (title, intro, content, status, updated_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING *`,
      [newTitle, newIntro, newContent, newStatus, userId]
    );
    return insertRes.rows && insertRes.rows.length > 0
      ? insertRes.rows[0]
      : { title: newTitle, intro: newIntro, content: newContent, status: newStatus, updated_by: userId };
  }

  const res = await db.query(
    `UPDATE about_content
     SET title = $1, intro = $2, content = $3, status = $4, updated_by = $5, updated_at = CURRENT_TIMESTAMP
     WHERE id = $6
     RETURNING *`,
    [newTitle, newIntro, newContent, newStatus, userId, existing.id]
  );

  return res.rows && res.rows.length > 0 ? res.rows[0] : existing;
}

module.exports = {
  getAboutContent,
  updateAboutContent,
};
