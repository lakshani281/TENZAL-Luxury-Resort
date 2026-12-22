/**
 * Unified Bounded Rate Limiter Middleware
 * TENZAL Luxury Resort
 *
 * Consolidates all API rate-limiting policies behind a single bounded-memory
 * implementation that emits standard X-RateLimit-* headers on every response
 * and Retry-After on HTTP 429.
 *
 * DISTRIBUTED PRODUCTION NOTE:
 *   This default store operates strictly in-memory per Node.js process with a
 *   bounded entry cap (MAX_STORE_SIZE) to prevent memory exhaustion.
 *   Multi-instance / horizontally scaled production deployments require a shared
 *   Redis store (configured via REDIS_URL + a Redis store adapter) for cross-node
 *   enforcement. In-memory limiting is single-process protection only.
 */

const { isProductionHardened } = require('../config/envConfig');

let redisWarningLogged = false;

function warnIfRedisUnconfigured() {
  if (redisWarningLogged) return;
  if (isProductionHardened(process.env) && !process.env.REDIS_URL) {
    redisWarningLogged = true;
    console.warn(
      '[RateLimiter] Warning: REDIS_URL is not configured. Using single-process bounded in-memory rate limiting. Configure Redis for distributed multi-instance deployments.'
    );
  }
}

function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
}

/**
 * Create a bounded in-memory sliding/fixed-window rate limiter middleware.
 *
 * @param {Object} [options]
 * @param {number} [options.windowMs=60000] - Window length in ms
 * @param {number} [options.max] - Maximum requests per window (alias: maxRequests)
 * @param {number} [options.maxRequests] - Legacy alias for max
 * @param {number} [options.maxStoreSize=10000] - Max distinct keys tracked in RAM
 * @param {string|Function} [options.message] - Custom 429 message or (retryAfterSec) => string
 * @param {Function} [options.keyGenerator] - Custom key function (req) => string
 */
function createRateLimiter(options = {}) {
  const windowMs = Number(options.windowMs) > 0 ? Number(options.windowMs) : 60 * 1000;
  const maxRequests = Number(options.max ?? options.maxRequests) > 0
    ? Number(options.max ?? options.maxRequests)
    : 30;
  const maxStoreSize = Number(options.maxStoreSize) > 0 ? Number(options.maxStoreSize) : 10000;
  const keyGenerator = typeof options.keyGenerator === 'function' ? options.keyGenerator : getClientIp;

  const store = new Map();

  function cleanupExpired() {
    const now = Date.now();
    for (const [key, record] of store.entries()) {
      if (record.resetTime <= now) {
        store.delete(key);
      }
    }
  }

  const cleanupIntervalMs = Math.min(Math.max(windowMs, 30 * 1000), 15 * 60 * 1000);
  const cleanupTimer = setInterval(cleanupExpired, cleanupIntervalMs);
  if (cleanupTimer && typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  function middleware(req, res, next) {
    warnIfRedisUnconfigured();

    const key = String(keyGenerator(req) || 'unknown');
    const now = Date.now();

    if (store.size >= maxStoreSize && !store.has(key)) {
      cleanupExpired();
      if (store.size >= maxStoreSize) {
        const oldestKey = store.keys().next().value;
        if (oldestKey !== undefined) {
          store.delete(oldestKey);
        }
      }
    }

    let record = store.get(key);
    if (!record || record.resetTime <= now) {
      record = {
        count: 1,
        resetTime: now + windowMs,
      };
      store.set(key, record);
    } else {
      record.count += 1;
    }

    const resetEpochSec = Math.ceil(record.resetTime / 1000);
    const remaining = Math.max(0, maxRequests - record.count);

    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetEpochSec));

    if (record.count > maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((record.resetTime - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));

      const defaultMsg = `Too many requests. Please try again after ${retryAfterSeconds} seconds.`;
      const customMsg =
        typeof options.message === 'function'
          ? options.message(retryAfterSeconds)
          : options.message
            ? `${options.message}. Please try again later.`
            : defaultMsg;

      return res.status(429).json({
        status: 'error',
        success: false,
        message: customMsg,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterMs: Math.max(0, record.resetTime - now),
      });
    }

    return next();
  }

  middleware._resetForTests = () => store.clear();
  middleware._getStoreSize = () => store.size;

  return middleware;
}

// Pre-configured security rate limiters
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many authentication attempts',
});

const passwordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many password or recovery attempts',
});

const refreshLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many token refresh attempts',
});

const bookingCreateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Too many booking requests',
});

const orderCreationRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 10,
  message: (sec) => `Too many order placement requests from this IP. Please try again after ${sec} seconds.`,
});

const orderTrackingRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: (sec) => `Too many order tracking requests from this IP. Please try again after ${sec} seconds.`,
});

const sensitiveUserLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many user management requests',
});

const publicReadLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: (sec) => `Too many requests. Please try again after ${sec} seconds.`,
});

module.exports = {
  createRateLimiter,
  authLimiter,
  passwordLimiter,
  refreshLimiter,
  bookingCreateLimiter,
  orderCreationRateLimiter,
  orderTrackingRateLimiter,
  sensitiveUserLimiter,
  publicReadLimiter,
};
