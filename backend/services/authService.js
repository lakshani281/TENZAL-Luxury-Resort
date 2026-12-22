/**
 * Authentication, Session Rotation, Email Verification & Password Recovery Service
 * TENZAL Luxury Resort
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const {
  JWT_SECRET,
  JWT_ALGORITHM,
  JWT_ISSUER,
  JWT_AUDIENCE,
} = require('../middleware/auth');
const emailService = require('./emailService');

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h';
const REFRESH_TOKEN_EXPIRES_DAYS = Math.max(1, Number.parseInt(process.env.REFRESH_TOKEN_EXPIRES_DAYS || '14', 10) || 14);
const PASSWORD_RESET_EXPIRES_MINUTES = Math.min(
  60,
  Math.max(5, Number.parseInt(process.env.PASSWORD_RESET_EXPIRES_MINUTES || '30', 10) || 30)
);
const EMAIL_VERIFY_EXPIRES_HOURS = Math.max(1, Number.parseInt(process.env.EMAIL_VERIFY_EXPIRES_HOURS || '24', 10) || 24);
const BCRYPT_SALT_ROUNDS = Math.min(
  14,
  Math.max(10, Number.parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10) || 12)
);

// Constant-time mitigation hash for unknown-email login attempts
const DUMMY_BCRYPT_HASH = '$2b$10$2co0duJDRAnJdQuq8OyT8eOQ4L6ivNmA2Yy0aeZzF9jC4t46O7n3.';

function sha256Hex(raw) {
  return crypto.createHash('sha256').update(String(raw), 'utf8').digest('hex');
}

function generateOpaqueToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Generate signed HS256 JWT access token with issuer & audience claims.
 */
function generateToken(payload) {
  return jwt.sign(payload, JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: JWT_EXPIRES_IN,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}

/**
 * Create a DB-backed rotating refresh token (returns raw opaque token to caller;
 * only SHA-256 hash is persisted in PostgreSQL). Skipped cleanly in memory mode.
 */
async function issueRefreshToken(userId, existingFamilyId = null, client = db) {
  if (db.isMemoryMode()) {
    return null;
  }

  const rawToken = generateOpaqueToken(40);
  const tokenHash = sha256Hex(rawToken);
  const familyId = existingFamilyId || crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000);

  await client.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [userId, tokenHash, familyId, expiresAt]
  );

  return rawToken;
}

/**
 * Remove sensitive credentials from user object
 */
function sanitizeUser(user, profile = {}) {
  const { password_hash, token_version, password_changed_at, ...safeUser } = user;
  const resolvedCountry =
    profile.country !== undefined
      ? profile.country
      : user.country !== undefined
        ? user.country
        : 'Sri Lanka';
  return {
    ...safeUser,
    email_verified: user.email_verified !== undefined ? Boolean(user.email_verified) : false,
    phone: profile.phone ?? user.phone ?? '',
    country: resolvedCountry ?? '',
    address: profile.address ?? user.address ?? '',
    avatar_url: profile.avatar_url ?? user.avatar_url ?? null,
    date_of_birth: profile.date_of_birth ?? user.date_of_birth ?? null,
  };
}

/**
 * Register a new user account (always guest role, wrapped in a DB transaction).
 * Does NOT auto-verify email or grant access to historical walk-in bookings.
 */
async function register({ name, email, password, phone, country, address }) {
  const cleanEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  const client = await db.connect();
  let newUser;
  let roleId;
  let roleName;
  let refreshToken = null;
  let verificationToken = null;

  try {
    await client.query('BEGIN');

    const existingRes = await client.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
      [cleanEmail]
    );
    if (existingRes.rows && existingRes.rows.length > 0) {
      const err = new Error('An account with this email address already exists.');
      err.status = 409;
      throw err;
    }

    const roleRes = await client.query(
      'SELECT id, name FROM roles WHERE LOWER(name) = LOWER($1)',
      ['guest']
    );
    roleId = roleRes.rows && roleRes.rows.length > 0 ? roleRes.rows[0].id : 3;
    roleName = roleRes.rows && roleRes.rows.length > 0 ? roleRes.rows[0].name : 'guest';

    const userRes = await client.query(
      `INSERT INTO users (name, email, password_hash, role_id, is_active, email_verified, last_login_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, TRUE, FALSE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING id, name, email, role_id, is_active, email_verified, token_version, created_at`,
      [name.trim(), cleanEmail, passwordHash, roleId]
    );

    newUser = userRes.rows[0];

    await client.query(
      `INSERT INTO user_profiles (user_id, phone, country, address, created_at, updated_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [newUser.id, phone ? phone.trim() : null, country ? country.trim() : 'Sri Lanka', address ? address.trim() : null]
    );

    refreshToken = await issueRefreshToken(newUser.id, null, client);

    if (!db.isMemoryMode()) {
      verificationToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(verificationToken);
      const expiresAt = new Date(Date.now() + EMAIL_VERIFY_EXPIRES_HOURS * 60 * 60 * 1000);
      await client.query(
        `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [newUser.id, tokenHash, expiresAt]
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

  // Send verification email (non-fatal if email provider unconfigured or transiently unavailable)
  if (verificationToken) {
    try {
      await emailService.sendEmailVerificationEmail({
        to: newUser.email,
        name: newUser.name,
        verificationToken,
        expiresHours: EMAIL_VERIFY_EXPIRES_HOURS,
      });
    } catch {
      // Non-fatal: registration already committed; user can resend verification later
    }
  }

  const token = generateToken({
    id: newUser.id,
    email: newUser.email,
    role: roleName,
    role_id: roleId,
    token_version: Number(newUser.token_version ?? 0),
  });

  return {
    user: sanitizeUser(
      { ...newUser, role: roleName, email_verified: false },
      { phone: phone ? phone.trim() : '', country: country ? country.trim() : 'Sri Lanka', address: address ? address.trim() : '' }
    ),
    token,
    ...(refreshToken ? { refresh_token: refreshToken } : {}),
  };
}

/**
 * Login user with email and password (constant-time on missing account).
 */
async function login({ email, password }) {
  const cleanEmail = email.trim().toLowerCase();

  const res = await db.query(
    `SELECT u.id, u.name, u.email, u.password_hash, u.role_id, u.is_active, u.email_verified, u.token_version, r.name AS role
     FROM users u
     JOIN roles r ON u.role_id = r.id
     WHERE LOWER(u.email) = LOWER($1)`,
    [cleanEmail]
  );

  if (!res.rows || res.rows.length === 0) {
    // Perform dummy bcrypt comparison to mitigate timing-based account enumeration
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    const err = new Error('Invalid email or password.');
    err.status = 401;
    throw err;
  }

  const user = res.rows[0];

  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    const err = new Error('Invalid email or password.');
    err.status = 401;
    throw err;
  }

  if (!user.is_active) {
    const err = new Error('Your account has been deactivated. Please contact resort management.');
    err.status = 403;
    err.code = 'ACCOUNT_DEACTIVATED';
    err.appCode = 'ACCOUNT_DEACTIVATED';
    throw err;
  }

  try {
    await db.query('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = $1', [user.id]);
  } catch {
    // Non-fatal
  }

  const profileRes = await db.query(
    'SELECT phone, country, address, avatar_url, date_of_birth FROM user_profiles WHERE user_id = $1',
    [user.id]
  );
  const profile = profileRes.rows && profileRes.rows[0] ? profileRes.rows[0] : {};

  const token = generateToken({
    id: user.id,
    email: user.email,
    role: user.role,
    role_id: user.role_id,
    token_version: Number(user.token_version ?? 0),
  });

  const refreshToken = await issueRefreshToken(user.id);

  return {
    user: sanitizeUser(user, profile),
    token,
    ...(refreshToken ? { refresh_token: refreshToken } : {}),
  };
}

/**
 * Rotate a DB-backed refresh token. Detects token reuse and revokes the full family if replayed.
 */
async function rotateRefreshToken(rawRefreshToken) {
  if (!rawRefreshToken || typeof rawRefreshToken !== 'string' || rawRefreshToken.trim().length < 20) {
    const err = new Error('Invalid refresh token.');
    err.status = 401;
    err.code = 'TOKEN_INVALID';
    err.appCode = 'TOKEN_INVALID';
    throw err;
  }

  if (db.isMemoryMode()) {
    const err = new Error('Refresh token rotation requires PostgreSQL mode.');
    err.status = 401;
    err.code = 'TOKEN_INVALID';
    err.appCode = 'TOKEN_INVALID';
    throw err;
  }

  const tokenHash = sha256Hex(rawRefreshToken.trim());
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    const tokenRes = await client.query(
      `SELECT rt.*, u.email, u.role_id, u.is_active, u.token_version, r.name AS role
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       JOIN roles r ON r.id = u.role_id
       WHERE rt.token_hash = $1
       FOR UPDATE OF rt`,
      [tokenHash]
    );

    if (!tokenRes.rows || tokenRes.rows.length === 0) {
      const err = new Error('Refresh token is invalid or unrecognized.');
      err.status = 401;
      err.code = 'TOKEN_INVALID';
      err.appCode = 'TOKEN_INVALID';
      throw err;
    }

    const row = tokenRes.rows[0];

    // Reuse detection: if already revoked or replaced, revoke entire family immediately
    if (row.revoked_at || row.replaced_by_hash) {
      await client.query(
        `UPDATE refresh_tokens
         SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
         WHERE family_id = $1`,
        [row.family_id]
      );
      await client.query('COMMIT');
      const code = row.replaced_by_hash ? 'REFRESH_TOKEN_REUSED' : 'TOKEN_REVOKED';
      const err = new Error('Refresh token has already been used or revoked. Please log in again.');
      err.status = 401;
      err.code = code;
      err.appCode = code;
      throw err;
    }

    if (new Date(row.expires_at) <= new Date()) {
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = $1',
        [row.id]
      );
      await client.query('COMMIT');
      const err = new Error('Refresh token expired. Please log in again.');
      err.status = 401;
      err.code = 'TOKEN_EXPIRED';
      err.appCode = 'TOKEN_EXPIRED';
      throw err;
    }

    if (!row.is_active) {
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND revoked_at IS NULL',
        [row.user_id]
      );
      await client.query('COMMIT');
      const err = new Error('Account has been deactivated. Please contact the resort administrator.');
      err.status = 403;
      err.code = 'ACCOUNT_DEACTIVATED';
      err.appCode = 'ACCOUNT_DEACTIVATED';
      throw err;
    }

    const newRawRefresh = generateOpaqueToken(40);
    const newHash = sha256Hex(newRawRefresh);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000);

    await client.query(
      `UPDATE refresh_tokens
       SET revoked_at = CURRENT_TIMESTAMP, replaced_by_hash = $1
       WHERE id = $2`,
      [newHash, row.id]
    );

    await client.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [row.user_id, newHash, row.family_id, expiresAt]
    );

    await client.query('COMMIT');

    const newAccessToken = generateToken({
      id: row.user_id,
      email: row.email,
      role: row.role,
      role_id: row.role_id,
      token_version: Number(row.token_version ?? 0),
    });

    return {
      token: newAccessToken,
      refresh_token: newRawRefresh,
    };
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
}

/**
 * Get currently authenticated user details
 */
async function getMe(userId) {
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
    const err = new Error('User not found.');
    err.status = 404;
    throw err;
  }

  return sanitizeUser(res.rows[0]);
}

/**
 * Change user password & revoke all active JWTs and refresh tokens
 */
async function changePassword(userId, { currentPassword, newPassword }) {
  const res = await db.query('SELECT password_hash FROM users WHERE id = $1', [userId]);

  if (!res.rows || res.rows.length === 0) {
    const err = new Error('User not found.');
    err.status = 404;
    throw err;
  }

  const user = res.rows[0];
  const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
  if (!isMatch) {
    const err = new Error('Current password is incorrect.');
    err.status = 400;
    throw err;
  }

  const newHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);

  await db.query(
    `UPDATE users
     SET password_hash = $1,
         token_version = COALESCE(token_version, 0) + 1,
         password_changed_at = CURRENT_TIMESTAMP,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $2`,
    [newHash, userId]
  );

  if (!db.isMemoryMode()) {
    await db.query(
      'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND revoked_at IS NULL',
      [userId]
    );
  }

  return {
    success: true,
    message: 'Password updated successfully. Please log in again with your new password.',
  };
}

/**
 * Request password reset: generates CSPRNG token, stores SHA-256 hash only,
 * dispatches email via emailService, and returns an enumeration-safe generic message.
 */
async function requestPasswordReset({ email, ip = null }) {
  const genericResponse = {
    success: true,
    message: 'If an active account matches that email address, password reset instructions have been sent.',
  };

  if (db.isMemoryMode()) {
    return genericResponse;
  }

  const cleanEmail = email.trim().toLowerCase();
  const res = await db.query(
    'SELECT id, name, email, is_active FROM users WHERE LOWER(email) = LOWER($1)',
    [cleanEmail]
  );

  if (!res.rows || res.rows.length === 0 || !res.rows[0].is_active) {
    return genericResponse;
  }

  const user = res.rows[0];
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_EXPIRES_MINUTES * 60 * 1000);

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    // Invalidate any prior unused reset tokens for this user
    await client.query(
      'UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND used_at IS NULL',
      [user.id]
    );
    await client.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, requested_ip)
       VALUES ($1, $2, $3, $4)`,
      [user.id, tokenHash, expiresAt, ip ? String(ip).slice(0, 64) : null]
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

  await emailService
    .sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetToken: rawToken,
      expiresMinutes: PASSWORD_RESET_EXPIRES_MINUTES,
    })
    .catch(() => {});

  return genericResponse;
}

/**
 * Reset password using a single-use CSPRNG token.
 * Atomically marks token used, updates password hash, bumps token_version,
 * and revokes all active refresh tokens.
 */
async function resetPassword({ token, newPassword }) {
  if (db.isMemoryMode()) {
    const err = new Error('Password reset requires PostgreSQL mode.');
    err.status = 503;
    throw err;
  }

  const tokenHash = sha256Hex(token.trim());
  const newHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);

  const client = await db.connect();
  try {
    await client.query('BEGIN');

    const tokenRes = await client.query(
      `SELECT prt.id, prt.user_id, prt.expires_at, prt.used_at, u.is_active
       FROM password_reset_tokens prt
       JOIN users u ON u.id = prt.user_id
       WHERE prt.token_hash = $1
       FOR UPDATE OF prt`,
      [tokenHash]
    );

    if (!tokenRes.rows || tokenRes.rows.length === 0) {
      const err = new Error('Invalid or expired password reset token.');
      err.status = 400;
      err.code = 'INVALID_RESET_TOKEN';
      err.appCode = 'INVALID_RESET_TOKEN';
      throw err;
    }

    const row = tokenRes.rows[0];
    if (row.used_at || new Date(row.expires_at) <= new Date()) {
      const err = new Error('Invalid or expired password reset token.');
      err.status = 400;
      err.code = 'INVALID_RESET_TOKEN';
      err.appCode = 'INVALID_RESET_TOKEN';
      throw err;
    }

    if (!row.is_active) {
      const err = new Error('Account has been deactivated. Please contact the resort administrator.');
      err.status = 403;
      err.code = 'ACCOUNT_DEACTIVATED';
      err.appCode = 'ACCOUNT_DEACTIVATED';
      throw err;
    }

    await client.query(
      `UPDATE password_reset_tokens
       SET used_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND used_at IS NULL`,
      [row.user_id]
    );

    await client.query(
      `UPDATE users
       SET password_hash = $1,
           token_version = COALESCE(token_version, 0) + 1,
           password_changed_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [newHash, row.user_id]
    );

    await client.query(
      `UPDATE refresh_tokens
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [row.user_id]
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

  return {
    success: true,
    message: 'Password has been reset successfully. All prior sessions have been signed out. Please log in with your new password.',
  };
}

/**
 * Verify user's email address via single-use hashed token.
 */
async function verifyEmail(rawToken) {
  if (db.isMemoryMode()) {
    const err = new Error('Email verification requires PostgreSQL mode.');
    err.status = 503;
    throw err;
  }

  const tokenHash = sha256Hex(rawToken.trim());
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    const res = await client.query(
      `SELECT id, user_id, expires_at, used_at
       FROM email_verification_tokens
       WHERE token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    if (!res.rows || res.rows.length === 0) {
      const err = new Error('Invalid or expired verification token.');
      err.status = 400;
      throw err;
    }

    const row = res.rows[0];
    if (row.used_at || new Date(row.expires_at) <= new Date()) {
      const err = new Error('Invalid or expired verification token.');
      err.status = 400;
      throw err;
    }

    await client.query(
      'UPDATE email_verification_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND used_at IS NULL',
      [row.user_id]
    );

    await client.query(
      `UPDATE users
       SET email_verified = TRUE,
           email_verified_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [row.user_id]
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

  return { success: true, message: 'Email address verified successfully.' };
}

/**
 * Resend verification email for an authenticated unverified account.
 */
async function resendVerificationEmail(userId) {
  if (db.isMemoryMode()) {
    return { success: true, message: 'Verification email request processed.' };
  }

  const userRes = await db.query(
    'SELECT id, name, email, email_verified, is_active FROM users WHERE id = $1',
    [userId]
  );

  if (!userRes.rows || userRes.rows.length === 0) {
    const err = new Error('User not found.');
    err.status = 404;
    throw err;
  }

  const user = userRes.rows[0];
  if (user.email_verified) {
    return { success: true, message: 'Email address is already verified.' };
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + EMAIL_VERIFY_EXPIRES_HOURS * 60 * 60 * 1000);

  await db.query(
    'UPDATE email_verification_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND used_at IS NULL',
    [user.id]
  );
  await db.query(
    `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [user.id, tokenHash, expiresAt]
  );

  await emailService
    .sendEmailVerificationEmail({
      to: user.email,
      name: user.name,
      verificationToken: rawToken,
      expiresHours: EMAIL_VERIFY_EXPIRES_HOURS,
    })
    .catch(() => {});

  return { success: true, message: 'Verification instructions have been sent to your email address.' };
}

/**
 * Atomically invalidate active tokens (and refresh tokens) for a user.
 */
async function revokeUserTokens(userId, expectedTokenVersion = null) {
  let revoked = false;
  if (expectedTokenVersion !== null && expectedTokenVersion !== undefined) {
    const parsedVersion = Number(expectedTokenVersion);
    if (!Number.isInteger(parsedVersion) || parsedVersion < 0) {
      return false;
    }

    const res = await db.query(
      `UPDATE users
       SET token_version = COALESCE(token_version, 0) + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
         AND is_active = TRUE
         AND COALESCE(token_version, 0) = $2
       RETURNING id, token_version`,
      [userId, parsedVersion]
    );
    revoked = Boolean(res.rows && res.rows.length > 0);
  } else {
    const res = await db.query(
      `UPDATE users
       SET token_version = COALESCE(token_version, 0) + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
         AND is_active = TRUE
       RETURNING id, token_version`,
      [userId]
    );
    revoked = Boolean(res.rows && res.rows.length > 0);
  }

  if (revoked && !db.isMemoryMode()) {
    await db
      .query(
        'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND revoked_at IS NULL',
        [userId]
      )
      .catch(() => {});
  }

  return revoked;
}

module.exports = {
  register,
  login,
  getMe,
  changePassword,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
  resendVerificationEmail,
  rotateRefreshToken,
  revokeUserTokens,
  sanitizeUser,
  generateToken,
  sha256Hex,
};
