/**
 * Authentication and Authorization Middleware
 * TENZAL Luxury Resort - User Management & Security Module
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { isProductionHardened } = require('../config/envConfig');
const { createRateLimiter } = require('./rateLimiter');

const MIN_PRODUCTION_JWT_SECRET_BYTES = 32;
const JWT_ALGORITHM = 'HS256';
const JWT_ISSUER = (process.env.JWT_ISSUER || 'tenzal-luxury-resort-api').trim();
const JWT_AUDIENCE = (process.env.JWT_AUDIENCE || 'tenzal-clients').trim();

function resolveJwtSecret(env = process.env) {
  const secret = (env.JWT_SECRET || '').trim();
  const hardened = isProductionHardened(env);

  if (secret !== '') {
    if (hardened && Buffer.byteLength(secret, 'utf8') < MIN_PRODUCTION_JWT_SECRET_BYTES) {
      throw new Error(
        `Weak JWT_SECRET configuration in production. JWT_SECRET must be at least ${MIN_PRODUCTION_JWT_SECRET_BYTES} bytes long.`
      );
    }
    return secret;
  }

  if (hardened) {
    throw new Error(
      'Missing required JWT_SECRET configuration in production. Set a strong JWT_SECRET environment variable (minimum 32 bytes).'
    );
  }

  console.warn(
    '[Auth] Warning: JWT_SECRET is not set. Using an ephemeral per-process secret for non-production only.'
  );
  return crypto.randomBytes(32).toString('hex');
}

const JWT_SECRET = resolveJwtSecret();

function verifyAccessToken(token) {
  return jwt.verify(token, JWT_SECRET, {
    algorithms: [JWT_ALGORITHM],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}

/**
 * Authenticate incoming requests via Bearer JWT token.
 * Attaches decoded user object and live database profile info to req.user.
 */
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. No Bearer token provided.',
      });
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Invalid authorization token format.',
      });
    }

    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({
          success: false,
          message: 'Session expired. Please log in again.',
          code: 'TOKEN_EXPIRED',
        });
      }
      return res.status(401).json({
        success: false,
        message: 'Invalid or malformed authentication token.',
        code: 'TOKEN_INVALID',
      });
    }

    // Verify user exists, is active, and token has not been revoked
    const userResult = await db.query(
      `SELECT u.id, u.name, u.email, u.role_id, u.is_active,
              u.token_version, u.password_changed_at, u.email_verified, r.name AS role
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = $1`,
      [decoded.id]
    );

    if (!userResult.rows || userResult.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'User account no longer exists.',
        code: 'TOKEN_INVALID',
      });
    }

    const user = userResult.rows[0];

    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        message: 'Account has been deactivated. Please contact the resort administrator.',
        code: 'ACCOUNT_DEACTIVATED',
      });
    }

    // Validate token_version revocation (authoritative clock-independent mechanism)
    const currentTokenVersion = Number(user.token_version ?? 0);
    const hasTokenVersionClaim = decoded.token_version !== undefined && decoded.token_version !== null;
    if (
      (currentTokenVersion > 0 && (!hasTokenVersionClaim || Number(decoded.token_version) !== currentTokenVersion)) ||
      (hasTokenVersionClaim && Number(decoded.token_version) !== currentTokenVersion)
    ) {
      return res.status(401).json({
        success: false,
        message: 'Session has been invalidated. Please log in again.',
        code: 'TOKEN_REVOKED',
      });
    }

    // Backward-compatible fallback for legacy tokens without a token_version claim
    if (!hasTokenVersionClaim && user.password_changed_at && typeof decoded.iat === 'number') {
      const changedAtSec = Math.floor(new Date(user.password_changed_at).getTime() / 1000);
      if (!Number.isNaN(changedAtSec) && decoded.iat < changedAtSec) {
        return res.status(401).json({
          success: false,
          message: 'Password was recently changed. Please log in again.',
          code: 'TOKEN_REVOKED',
        });
      }
    }

    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      role_id: user.role_id,
      token_version: currentTokenVersion,
      email_verified: user.email_verified !== undefined ? Boolean(user.email_verified) : false,
    };

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Optional authentication for public catalog endpoints that adapt response visibility
 * for authenticated admin/staff callers without failing public requests.
 * Rejects malformed/invalid tokens if an Authorization header IS provided.
 */
function optionalAuthenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    req.user = null;
    return next();
  }
  return authenticate(req, res, next);
}

/**
 * Authorize requests based on explicit allowlist of required role(s).
 */
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized. Authentication must precede authorization.',
      });
    }

    const userRole = (req.user.role || '').toLowerCase();
    const hasRole = allowedRoles.some((r) => r.toLowerCase() === userRole);

    if (!hasRole) {
      return res.status(403).json({
        success: false,
        message: `Forbidden. Access denied for role '${req.user.role}'. Required: ${allowedRoles.join(' or ')}.`,
      });
    }

    next();
  };
}

module.exports = {
  authenticate,
  optionalAuthenticate,
  authorize,
  createRateLimiter,
  resolveJwtSecret,
  verifyAccessToken,
  JWT_SECRET,
  JWT_ALGORITHM,
  JWT_ISSUER,
  JWT_AUDIENCE,
  MIN_PRODUCTION_JWT_SECRET_BYTES,
};
