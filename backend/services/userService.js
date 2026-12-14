/**
 * User & Profile Management Service
 * TENZAL Luxury Resort - User Management Module | Student ID: 22CIS0274
 */

const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { sanitizeUser } = require('./authService');

/**
 * Get profile for authenticated user
 */
async function getUserProfile(userId) {
  const res = await db.query(
    `SELECT u.id, u.name, u.email, u.role_id, u.is_active, u.last_login_at, u.created_at,
            r.name AS role, r.description AS role_description,
            p.phone, p.country, p.address, p.avatar_url, p.date_of_birth
     FROM users u
     JOIN roles r ON u.role_id = r.id
     LEFT JOIN user_profiles p ON u.id = p.user_id
     WHERE u.id = $1`,
    [userId]
  );

  if (!res.rows || res.rows.length === 0) {
    const err = new Error('User profile not found.');
    err.status = 404;
    throw err;
  }

  return sanitizeUser(res.rows[0]);
}

/**
 * Update authenticated user's profile
 */
async function updateUserProfile(userId, { name, phone, country, address, date_of_birth, avatar_url }) {
  // Update name in users table if provided
  if (name !== undefined && name.trim() !== '') {
    await db.query(
      'UPDATE users SET name = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [name.trim(), userId]
    );
  }

  // Check if profile row exists
  const checkProfile = await db.query(
    'SELECT id FROM user_profiles WHERE user_id = $1',
    [userId]
  );

  if (!checkProfile.rows || checkProfile.rows.length === 0) {
    await db.query(
      `INSERT INTO user_profiles (user_id, phone, country, address, avatar_url, date_of_birth, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [userId, phone || null, country || 'Sri Lanka', address || null, avatar_url || null, date_of_birth || null]
    );
  } else {
    // Build update query dynamically
    const updates = [];
    const params = [];
    let idx = 1;

    if (phone !== undefined) {
      updates.push(`phone = $${idx++}`);
      params.push(phone);
    }
    if (country !== undefined) {
      updates.push(`country = $${idx++}`);
      params.push(country);
    }
    if (address !== undefined) {
      updates.push(`address = $${idx++}`);
      params.push(address);
    }
    if (date_of_birth !== undefined) {
      updates.push(`date_of_birth = $${idx++}`);
      params.push(date_of_birth);
    }
    if (avatar_url !== undefined) {
      updates.push(`avatar_url = $${idx++}`);
      params.push(avatar_url);
    }

    if (updates.length > 0) {
      updates.push(`updated_at = CURRENT_TIMESTAMP`);
      params.push(userId);
      await db.query(
        `UPDATE user_profiles SET ${updates.join(', ')} WHERE user_id = $${idx}`,
        params
      );
    }
  }

  return getUserProfile(userId);
}

/**
 * Admin: Get all users with search, role, and status filters,
 * including pre-aggregated booking and food order counts (no join row duplication).
 */
async function getAllUsers({ search, role, status } = {}) {
  let query = `
    SELECT u.id, u.name, u.email, u.role_id, u.is_active, u.last_login_at, u.created_at, u.updated_at,
           r.name AS role, r.name AS role_name,
           p.phone, p.country, p.address, p.avatar_url, p.date_of_birth,
           COALESCE(b_counts.bookings_count, 0)::int AS bookings_count,
           COALESCE(o_counts.orders_count, 0)::int AS orders_count
    FROM users u
    JOIN roles r ON u.role_id = r.id
    LEFT JOIN user_profiles p ON u.id = p.user_id
    LEFT JOIN (
      SELECT user_id, COUNT(*)::int AS bookings_count
      FROM bookings
      WHERE user_id IS NOT NULL
      GROUP BY user_id
    ) b_counts ON b_counts.user_id = u.id
    LEFT JOIN (
      SELECT customer_id, COUNT(*)::int AS orders_count
      FROM orders
      WHERE customer_id IS NOT NULL
      GROUP BY customer_id
    ) o_counts ON o_counts.customer_id = u.id
    WHERE 1=1
  `;
  const params = [];
  let paramIdx = 1;

  if (role) {
    query += ` AND LOWER(r.name) = LOWER($${paramIdx++})`;
    params.push(role);
  }

  if (status !== undefined && status !== null && status !== '') {
    const isActive = status === 'active' || status === true || status === 'true';
    query += ` AND u.is_active = $${paramIdx++}`;
    params.push(isActive);
  }

  if (search && search.trim() !== '') {
    query += ` AND (LOWER(u.name) LIKE $${paramIdx} OR LOWER(u.email) LIKE $${paramIdx} OR LOWER(COALESCE(p.phone, '')) LIKE $${paramIdx})`;
    params.push(`%${search.trim().toLowerCase()}%`);
    paramIdx++;
  }

  query += ` ORDER BY u.created_at DESC`;

  const res = await db.query(query, params);
  return (res.rows || []).map((u) => sanitizeUser(u));
}

/**
 * Admin: Get single user by ID (with pre-aggregated booking & order counts)
 */
async function getUserById(id) {
  const res = await db.query(
    `SELECT u.id, u.name, u.email, u.role_id, u.is_active, u.last_login_at, u.created_at, u.updated_at,
            r.name AS role, r.name AS role_name,
            p.phone, p.country, p.address, p.avatar_url, p.date_of_birth,
            COALESCE(b_counts.bookings_count, 0)::int AS bookings_count,
            COALESCE(o_counts.orders_count, 0)::int AS orders_count
     FROM users u
     JOIN roles r ON u.role_id = r.id
     LEFT JOIN user_profiles p ON u.id = p.user_id
     LEFT JOIN (
       SELECT user_id, COUNT(*)::int AS bookings_count
       FROM bookings
       WHERE user_id IS NOT NULL
       GROUP BY user_id
     ) b_counts ON b_counts.user_id = u.id
     LEFT JOIN (
       SELECT customer_id, COUNT(*)::int AS orders_count
       FROM orders
       WHERE customer_id IS NOT NULL
       GROUP BY customer_id
     ) o_counts ON o_counts.customer_id = u.id
     WHERE u.id = $1`,
    [id]
  );

  if (!res.rows || res.rows.length === 0) {
    const err = new Error('User not found.');
    err.status = 404;
    throw err;
  }

  return sanitizeUser(res.rows[0]);
}

/**
 * Admin: Create a new staff or user account directly
 */
async function createUser({ name, email, password, role = 'staff', phone, country, address }) {
  const cleanEmail = email.trim().toLowerCase();

  if (
    !password ||
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 128 ||
    !/[A-Z]/.test(password) ||
    !/[0-9]/.test(password)
  ) {
    const err = new Error(
      'A valid password (8-128 characters including at least one uppercase letter and one numeric digit) is required when creating a user account.'
    );
    err.status = 400;
    throw err;
  }

  const existing = await db.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [cleanEmail]);
  if (existing.rows && existing.rows.length > 0) {
    const err = new Error('An account with this email address already exists.');
    err.status = 409;
    throw err;
  }

  const roleRes = await db.query('SELECT id, name FROM roles WHERE LOWER(name) = LOWER($1)', [role]);
  if (!roleRes.rows || roleRes.rows.length === 0) {
    const err = new Error(`Invalid role '${role}'.`);
    err.status = 400;
    throw err;
  }

  const roleId = roleRes.rows[0].id;
  const roleName = roleRes.rows[0].name;

  const passwordHash = await bcrypt.hash(password, 10);

  const userRes = await db.query(
    `INSERT INTO users (name, email, password_hash, role_id, is_active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
     RETURNING id, name, email, role_id, is_active, created_at`,
    [name.trim(), cleanEmail, passwordHash, roleId]
  );

  const newUser = userRes.rows[0];

  await db.query(
    `INSERT INTO user_profiles (user_id, phone, country, address, created_at, updated_at)
     VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
    [newUser.id, phone || null, country || 'Sri Lanka', address || null]
  );

  return sanitizeUser({ ...newUser, role: roleName }, { phone, country, address });
}

/**
 * Shared transactional administrator safety guard.
 * Locks the target user row and active administrator rows (FOR UPDATE OF u)
 * to prevent self-deactivation, self-deletion, and concurrent last-admin removal.
 */
async function lockAndValidateAdminMutation(client, {
  targetUserId,
  currentAdminId,
  nextRole = undefined,
  nextIsActive = undefined,
  isDeleting = false,
}) {
  const targetIdNum = Number(targetUserId);
  const actorIdNum = currentAdminId !== undefined && currentAdminId !== null ? Number(currentAdminId) : null;

  // Lock active admin rows first in deterministic ID order to avoid deadlocks under concurrency
  const activeAdminsRes = await client.query(
    `SELECT u.id
     FROM users u
     JOIN roles r ON u.role_id = r.id
     WHERE LOWER(r.name) = 'admin' AND u.is_active = TRUE
     ORDER BY u.id ASC
     FOR UPDATE OF u`
  );

  // Lock target user row
  const targetRes = await client.query(
    `SELECT u.id, u.name, u.email, u.role_id, u.is_active, r.name AS role
     FROM users u
     JOIN roles r ON u.role_id = r.id
     WHERE u.id = $1
     FOR UPDATE OF u`,
    [targetIdNum]
  );

  if (!targetRes.rows || targetRes.rows.length === 0) {
    const err = new Error('User not found.');
    err.status = 404;
    throw err;
  }

  const targetUser = targetRes.rows[0];
  const currentRoleLower = (targetUser.role || '').toLowerCase();
  const resolvedNextRole = nextRole !== undefined ? String(nextRole).trim().toLowerCase() : currentRoleLower;
  const resolvedNextActive = nextIsActive !== undefined ? Boolean(nextIsActive) : Boolean(targetUser.is_active);

  // 1. Block administrator self-deactivation on every path (PUT and PATCH)
  if (actorIdNum !== null && targetIdNum === actorIdNum && nextIsActive === false) {
    const err = new Error('Administrators cannot deactivate their own account.');
    err.status = 400;
    throw err;
  }

  // 2. Block administrator self-deletion
  if (actorIdNum !== null && targetIdNum === actorIdNum && isDeleting) {
    const err = new Error('Administrators cannot delete their own account.');
    err.status = 400;
    throw err;
  }

  // 3. Protect the last active administrator against demotion, deactivation, or deletion
  const isCurrentlyActiveAdmin = currentRoleLower === 'admin' && Boolean(targetUser.is_active);
  const removesActiveAdmin =
    isCurrentlyActiveAdmin &&
    (isDeleting || resolvedNextActive === false || resolvedNextRole !== 'admin');

  if (removesActiveAdmin) {
    const activeAdmins = activeAdminsRes.rows || [];
    const remainingActiveAdmins = activeAdmins.filter((row) => Number(row.id) !== targetIdNum).length;
    if (remainingActiveAdmins < 1) {
      const err = new Error(
        'Cannot complete this change. The resort must retain at least one active Administrator.'
      );
      err.status = 400;
      throw err;
    }
  }

  return targetUser;
}

/**
 * Admin: Update user details (transactional with full admin protection & token invalidation)
 */
async function updateUser(id, { name, email, role, phone, country, address, is_active }, currentAdminId = null) {
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    let newRoleId;
    let normalizedRole;
    if (role !== undefined) {
      normalizedRole = role.trim().toLowerCase();
      const roleRes = await client.query('SELECT id, name FROM roles WHERE LOWER(name) = LOWER($1)', [normalizedRole]);
      if (!roleRes.rows || roleRes.rows.length === 0) {
        const err = new Error(`Role '${role}' does not exist.`);
        err.status = 400;
        throw err;
      }
      newRoleId = roleRes.rows[0].id;
    }

    const user = await lockAndValidateAdminMutation(client, {
      targetUserId: id,
      currentAdminId,
      nextRole: normalizedRole,
      nextIsActive: is_active,
    });

    const userUpdates = [];
    const userParams = [];
    let idx = 1;
    let shouldRevokeTokens = false;

    if (name !== undefined) {
      userUpdates.push(`name = $${idx++}`);
      userParams.push(name.trim());
    }

    if (email !== undefined && email.trim().toLowerCase() !== user.email.toLowerCase()) {
      const cleanEmail = email.trim().toLowerCase();
      const duplicate = await client.query(
        'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id != $2',
        [cleanEmail, id]
      );
      if (duplicate.rows && duplicate.rows.length > 0) {
        const err = new Error('This email address is already in use by another account.');
        err.status = 409;
        throw err;
      }
      userUpdates.push(`email = $${idx++}`);
      userParams.push(cleanEmail);
      shouldRevokeTokens = true;
    }

    if (newRoleId !== undefined && Number(newRoleId) !== Number(user.role_id)) {
      userUpdates.push(`role_id = $${idx++}`);
      userParams.push(newRoleId);
      shouldRevokeTokens = true;
    }

    if (is_active !== undefined && Boolean(is_active) !== Boolean(user.is_active)) {
      userUpdates.push(`is_active = $${idx++}`);
      userParams.push(Boolean(is_active));
      if (!is_active) {
        shouldRevokeTokens = true;
      }
    }

    if (shouldRevokeTokens) {
      userUpdates.push('token_version = COALESCE(token_version, 0) + 1');
    }

    if (userUpdates.length > 0) {
      userUpdates.push('updated_at = CURRENT_TIMESTAMP');
      userParams.push(id);
      await client.query(
        `UPDATE users SET ${userUpdates.join(', ')} WHERE id = $${idx}`,
        userParams
      );
    }

    // Update profile fields inside the same transaction if provided
    if (phone !== undefined || country !== undefined || address !== undefined) {
      const checkProfile = await client.query(
        'SELECT id FROM user_profiles WHERE user_id = $1',
        [id]
      );
      if (!checkProfile.rows || checkProfile.rows.length === 0) {
        await client.query(
          `INSERT INTO user_profiles (user_id, phone, country, address, created_at, updated_at)
           VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [id, phone ?? null, country ?? 'Sri Lanka', address ?? null]
        );
      } else {
        const pUpdates = [];
        const pParams = [];
        let pIdx = 1;
        if (phone !== undefined) {
          pUpdates.push(`phone = $${pIdx++}`);
          pParams.push(phone);
        }
        if (country !== undefined) {
          pUpdates.push(`country = $${pIdx++}`);
          pParams.push(country);
        }
        if (address !== undefined) {
          pUpdates.push(`address = $${pIdx++}`);
          pParams.push(address);
        }
        if (pUpdates.length > 0) {
          pUpdates.push('updated_at = CURRENT_TIMESTAMP');
          pParams.push(id);
          await client.query(
            `UPDATE user_profiles SET ${pUpdates.join(', ')} WHERE user_id = $${pIdx}`,
            pParams
          );
        }
      }
    }

    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors on dropped connections
    }
    throw error;
  } finally {
    client.release();
  }

  return getUserById(id);
}

/**
 * Admin: Update user role (transactional with last-admin protection & token invalidation)
 */
async function updateUserRole(id, roleName, currentAdminId = null) {
  const cleanRole = roleName.trim().toLowerCase();
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    const roleRes = await client.query('SELECT id, name FROM roles WHERE LOWER(name) = LOWER($1)', [cleanRole]);
    if (!roleRes.rows || roleRes.rows.length === 0) {
      const err = new Error(`Role '${roleName}' does not exist.`);
      err.status = 400;
      throw err;
    }

    const newRoleId = roleRes.rows[0].id;
    const targetUser = await lockAndValidateAdminMutation(client, {
      targetUserId: id,
      currentAdminId,
      nextRole: cleanRole,
    });

    if (Number(targetUser.role_id) !== Number(newRoleId)) {
      await client.query(
        `UPDATE users
         SET role_id = $1,
             token_version = COALESCE(token_version, 0) + 1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [newRoleId, id]
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors
    }
    throw error;
  } finally {
    client.release();
  }

  return getUserById(id);
}

/**
 * Admin: Update user status (transactional with self-deactivation & last-admin protection)
 */
async function updateUserStatus(id, isActive, currentAdminId) {
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    await lockAndValidateAdminMutation(client, {
      targetUserId: id,
      currentAdminId,
      nextIsActive: Boolean(isActive),
    });

    if (!isActive) {
      await client.query(
        `UPDATE users
         SET is_active = $1,
             token_version = COALESCE(token_version, 0) + 1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [Boolean(isActive), id]
      );
    } else {
      await client.query(
        'UPDATE users SET is_active = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [Boolean(isActive), id]
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors
    }
    throw error;
  } finally {
    client.release();
  }

  return getUserById(id);
}

/**
 * Admin: Delete user (transactional with self-deletion & last-admin protection)
 */
async function deleteUser(id, currentAdminId) {
  const client = await db.connect();
  let deletedName = '';

  try {
    await client.query('BEGIN');

    const user = await lockAndValidateAdminMutation(client, {
      targetUserId: id,
      currentAdminId,
      isDeleting: true,
    });
    deletedName = user.name;

    await client.query('DELETE FROM users WHERE id = $1', [id]);
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors
    }
    throw error;
  } finally {
    client.release();
  }

  return { success: true, message: `User account for ${deletedName} removed successfully.` };
}

/**
 * Get all available roles
 */
async function getRoles() {
  const res = await db.query('SELECT id, name, description, created_at FROM roles ORDER BY id ASC');
  return res.rows || [];
}

module.exports = {
  getUserProfile,
  updateUserProfile,
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  updateUserRole,
  updateUserStatus,
  deleteUser,
  getRoles,
};
