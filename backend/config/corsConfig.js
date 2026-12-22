/**
 * Shared CORS Configuration for TENZAL Luxury Resort
 *
 * - Production: requires explicit CORS_ORIGIN (comma-separated) and rejects
 *   wildcard (*) origins when credentials are enabled.
 * - Development/Test: defaults to local Vite dev server origins if CORS_ORIGIN
 *   is not set.
 * - Non-browser clients (mobile native apps, curl, server-to-server) without an
 *   Origin header are permitted; disallowed browser origins are rejected with 403.
 */

const { isProductionHardened } = require('./envConfig');

function parseAllowedOrigins(rawOrigin = '') {
  return String(rawOrigin)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function buildCorsOptions(env = process.env) {
  const isProduction = isProductionHardened(env);
  const configuredOrigins = parseAllowedOrigins(env.CORS_ORIGIN);

  if (isProduction) {
    if (configuredOrigins.length === 0) {
      throw new Error(
        'Missing required CORS_ORIGIN configuration in production. Provide a comma-separated list of allowed origins.'
      );
    }
    if (configuredOrigins.includes('*')) {
      throw new Error(
        'Wildcard CORS_ORIGIN (*) is not permitted in production with credentials enabled.'
      );
    }
  }

  const allowedOrigins =
    configuredOrigins.length > 0
      ? configuredOrigins
      : ['http://localhost:5173', 'http://127.0.0.1:5173'];

  return {
    origin(requestOrigin, callback) {
      if (!requestOrigin) {
        return callback(null, true);
      }

      if (allowedOrigins.includes(requestOrigin)) {
        return callback(null, true);
      }

      const err = new Error('Origin not allowed by CORS policy.');
      err.statusCode = 403;
      err.isOperational = true;
      return callback(err, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    optionsSuccessStatus: 204,
  };
}

module.exports = {
  buildCorsOptions,
  parseAllowedOrigins,
};
