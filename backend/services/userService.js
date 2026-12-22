/**
 * User & Profile Management Service
 * TENZAL Luxury Resort
 */

const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { sanitizeUser } = require('./authService');
const { escapeLikePattern } = require('../validators/commonValidator');

const BCRYPT_SALT_ROUNDS = Math.min(
  14,
  Math.max(10, Number.parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10) || 12)
);

/**
 * Get profile for authenticated user
 */
async function getUserProfile(userId) {
  const res = await db.query(
    `SELECT u.id, u.name, u.email, u.role_id, u.is_active, u.email_verified, u.last_login_at, u.created_at,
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
 * Update authenticated user's profile (transactional, safe empty date_of_birth -> NULL)
 */
async function updateUserProfile(userId, { name, phone, country, address, date_of_birth, avatar_url }) {
  const normalizedDob =
    date_of_birth === undefined
      ? undefined
      : date_of_birth === null || String(date_of_birth).trim() === ''
        ? null
        : String(date_of_birth).trim();

  const normalizedAvatar =
    avatar_url === undefined
      ? undefined
      : avatar_url === null || String(avatar_url).trim() === ''
        ? null
        : String(avatar_url).trim();

  const normalizedPhone =
    phone === undefined
      ? undefined
      : phone === null || String(phone).trim() === ''
        ? null
        : String(phone).trim();

  const normalizedCountry =
    country === undefined
      ? undefined
      : country === null || String(country).trim() === ''
        ? null
        : String(country).trim();

  const normalizedAddress =
    address === undefined
      ? undefined
      : address === null || String(address).trim() === ''
        ? null
        : String(address).trim();

  const client = await db.connect();

  try {
    await client.query('BEGIN');

    if (name !== undefined && name.trim() !== '') {
      await client.query(
        'UPDATE users SET name = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [name.trim(), userId]
      );
    }

    const checkProfile = await client.query(
      'SELECT id FROM user_profiles WHERE user_id = $1',
      [userId]
    );

    if (!checkProfile.rows || checkProfile.rows.length === 0) {
      await client.query(
        `INSERT INTO user_profiles (user_id, phone, country, address, avatar_url, date_of_birth, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [
          userId,
          normalizedPhone ?? null,
          normalizedCountry ?? 'Sri Lanka',
          normalizedAddress ?? null,
          normalizedAvatar ?? null,
          normalizedDob ?? null,
        ]
      );
    } else {
      const updates = [];
      const params = [];
      let idx = 1;

      if (normalizedPhone !== undefined) {
        updates.push(`phone = $${idx++}`);
        params.push(normalizedPhone);
      }
      if (normalizedCountry !== undefined) {
        updates.push(`country = $${idx++}`);
        params.push(normalizedCountry);
      }
      if (normalizedAddress !== undefined) {
        updates.push(`address = $${idx++}`);
        params.push(normalizedAddress);
      }
      if (normalizedDob !== undefined) {
        updates.push(`date_of_birth = $${idx++}`);
        params.push(normalizedDob);
      }
      if (normalizedAvatar !== undefined) {
        updates.push(`avatar_url = $${idx++}`);
        params.push(normalizedAvatar);
      }

      if (updates.length > 0) {
        updates.push('updated_at = CURRENT_TIMESTAMP');
        params.push(userId);
        await client.query(
          `UPDATE user_profiles SET ${updates.join(', ')} WHERE user_id = $${idx}`,
          params
        );
      }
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

  return getUserProfile(userId);
}

/**
 * Admin: Get all users with search, role, status filters, and optional pagination,
 * including pre-aggregated booking and food order counts.
 */
async function getAllUsers({ search, role, status, pagination = null } = {}) {
  let whereClause = ' WHERE 1=1';
  const params = [];
  let paramIdx = 1;

  if (role) {
    whereClause += ` AND LOWER(r.name) = LOWER($${paramIdx++})`;
    params.push(role);
  }

  if (status !== undefined && status !== null && status !== '') {
    const isActive = status === 'active' || status === true || status === 'true';
    whereClause += ` AND u.is_active = $${paramIdx++}`;
    params.push(isActive);
  }

  if (search && search.trim() !== '') {
    const escaped = escapeLikePattern(search.trim().toLowerCase());
    whereClause += ` AND (LOWER(u.name) LIKE $${paramIdx} ESCAPE '\\' OR LOWER(u.email) LIKE $${paramIdx} ESCAPE '\\' OR LOWER(COALESCE(p.phone, '')) LIKE $${paramIdx} ESCAPE '\\')`;
    params.push(`%${escaped}%`);
    paramIdx++;
  }

  let total = null;
  if (pagination && !db.isMemoryMode()) {
    const countRes = await db.query(
      `SELECT COUNT(*)::int AS total
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN user_profiles p ON u.id = p.user_id
       ${whereClause}`,
      params
    );
    total = parseInt(countRes.rows[0]?.total || 0, 10);
  }

  let query = `
    SELECT u.id, u.name, u.email, u.role_id, u.is_active, u.email_verified, u.last_login_at, u.created_at, u.updated_at,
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
    ${whereClause}
    ORDER BY u.created_at DESC
  `;

  const queryParams = [...params];
  if (pagination && !db.isMemoryMode()) {
    const offset = (pagination.page - 1) * pagination.limit;
    query += ` LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`;
    queryParams.push(pagination.limit, offset);
  }

  const res = await db.query(query, queryParams);
  let users = (res.rows || []).map((u) => sanitizeUser(u));

  if (pagination && db.isMemoryMode()) {
    total = users.length;
    const offset = (pagination.page - 1) * pagination.limit;
    users = users.slice(offset, offset + pagination.limit);
  }

  if (pagination) {
    const resolvedTotal = total !== null ? total : users.length;
    return {
      users,
      total: resolvedTotal,
      pagination: {
        page: pagination.page,
        limit: pagination.limit,
        total: resolvedTotal,
        totalPages: Math.max(1, Math.ceil(resolvedTotal / pagination.limit)),
      },
    };
  }

  return { users, total: users.length };
}

/**
 * Admin: Get single user by ID (with pre-aggregated booking & order counts)
 */
async function getUserById(id) {
  const res = await db.query(
    `SELECT u.id, u.name, u.email, u.role_id, u.is_active, u.email_verified, u.last_login_at, u.created_at, u.updated_at,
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
 * Admin: Create a new staff or user account directly (transactional)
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

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
  const client = await db.connect();
  let newUser;
  let roleName;

  try {
    await client.query('BEGIN');

    const existing = await client.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [cleanEmail]);
    if (existing.rows && existing.rows.length > 0) {
      const err = new Error('An account with this email address already exists.');
      err.status = 409;
      throw err;
    }

    const roleRes = await client.query('SELECT id, name FROM roles WHERE LOWER(name) = LOWER($1)', [role.trim()]);
    if (!roleRes.rows || roleRes.rows.length === 0) {
      const err = new Error(`Invalid role '${role}'.`);
      err.status = 400;
      throw err;
    }

    const roleId = roleRes.rows[0].id;
    roleName = roleRes.rows[0].name;

    // Admin-provisioned accounts are marked email_verified = TRUE by administrative attestation
    const userRes = await client.query(
      `INSERT INTO users (name, email, password_hash, role_id, is_active, email_verified, email_verified_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, TRUE, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING id, name, email, role_id, is_active, email_verified, created_at`,
      [name.trim(), cleanEmail, passwordHash, roleId]
    );

    newUser = userRes.rows[0];

    await client.query(
      `INSERT INTO user_profiles (user_id, phone, country, address, created_at, updated_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [
        newUser.id,
        phone ? phone.trim() : null,
        country ? country.trim() : 'Sri Lanka',
        address ? address.trim() : null,
      ]
    );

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

  return sanitizeUser(
    { ...newUser, role: roleName, email_verified: true },
    { phone: phone ? phone.trim() : '', country: country ? country.trim() : 'Sri Lanka', address: address ? address.trim() : '' }
  );
}

/**
 * Shared transactional administrator safety guard.
 * Prevents:
 *  1. Admin self-deactivation
 *  2. Admin self-deletion
 *  3. Admin self-demotion (even when multiple admins exist)
 *  4. Concurrent removal/demotion/deactivation of the last active Administrator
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

  const activeAdminsRes = await client.query(
    `SELECT u.id
     FROM users u
     JOIN roles r ON u.role_id = r.id
     WHERE LOWER(r.name) = 'admin' AND u.is_active = TRUE
     ORDER BY u.id ASC
     FOR UPDATE OF u`
  );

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

  // 1. Block administrator self-deactivation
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

  // 3. Block administrator self-demotion
  if (
    actorIdNum !== null &&
    targetIdNum === actorIdNum &&
    currentRoleLower === 'admin' &&
    resolvedNextRole !== 'admin'
  ) {
    const err = new Error('Administrators cannot demote their own administrative role.');
    err.status = 400;
    throw err;
  }

  // 4. Protect the last active administrator against demotion, deactivation, or deletion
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

    if (shouldRevokeTokens && !db.isMemoryMode()) {
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND revoked_at IS NULL',
        [id]
      );
    }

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
      // Ignore rollback errors
    }
    throw error;
  } finally {
    client.release();
  }

  return getUserById(id);
}

/**
 * Admin: Update user role (transactional with self-demotion & last-admin protection & token invalidation)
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
      if (!db.isMemoryMode()) {
        await client.query(
          'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND revoked_at IS NULL',
          [id]
        );
      }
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

    const target = await lockAndValidateAdminMutation(client, {
      targetUserId: id,
      currentAdminId,
      nextIsActive: Boolean(isActive),
    });

    if (!isActive && target.is_active) {
      await client.query(
        `UPDATE users
         SET is_active = $1,
             token_version = COALESCE(token_version, 0) + 1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [false, id]
      );
      if (!db.isMemoryMode()) {
        await client.query(
          'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND revoked_at IS NULL',
          [id]
        );
      }
    } else if (Boolean(isActive) !== Boolean(target.is_active)) {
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
