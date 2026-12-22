/**
 * Compatibility Re-Export for Unified Rate Limiter
 * Canonical implementation lives in backend/middleware/rateLimiter.js
 */

const {
  createRateLimiter,
  orderTrackingRateLimiter,
  orderCreationRateLimiter,
} = require('../../middleware/rateLimiter');

module.exports = {
  createRateLimiter,
  orderTrackingRateLimiter,
  orderCreationRateLimiter,
};
