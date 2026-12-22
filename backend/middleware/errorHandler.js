/**
 * Global error handling middleware for Express.
 * Catches all errors thrown or passed via next(err).
 * Maps expected PostgreSQL SQLSTATE errors to safe 4xx responses.
 * Never exposes stack traces, credentials, or raw SQL details in production.
 */

const { isProductionHardened } = require('../config/envConfig');

const SAFE_APP_ERROR_CODES = new Set([
  'ACCOUNT_DEACTIVATED',
  'TOKEN_EXPIRED',
  'TOKEN_INVALID',
  'TOKEN_REVOKED',
  'REFRESH_TOKEN_REUSED',
  'REFRESH_TOKEN_INVALID',
  'RATE_LIMIT_EXCEEDED',
  'BOOKING_CONFLICT',
  'ROOM_NOT_FOUND',
  'ROOM_INACTIVE',
  'ROOM_DELIVERY_UNAUTHORIZED',
  'ITEM_UNAVAILABLE',
  'SPECIAL_INACTIVE',
  'EMAIL_NOT_VERIFIED',
  'INVALID_TRANSITION',
  'TERMINAL_STATE',
  'REASON_REQUIRED',
  'ORDER_NOT_FOUND',
  'INVALID_RESET_TOKEN',
  'CANCELLATION_POLICY_VIOLATION',
]);

class AppError extends Error {
  constructor(message, statusCode, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    if (code) {
      this.appCode = code;
      this.code = code;
    }
    Error.captureStackTrace(this, this.constructor);
  }
}

const errorHandler = (err, req, res, _next) => {
  const isProduction = isProductionHardened(process.env);

  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal Server Error';
  let isOperational = Boolean(err.isOperational || (statusCode >= 400 && statusCode < 500));
  let safeCode = null;

  const rawCode = err.appCode || err.code;
  if (typeof rawCode === 'string' && SAFE_APP_ERROR_CODES.has(rawCode)) {
    safeCode = rawCode;
  }

  // Handle malformed JSON request bodies cleanly
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    message = 'Invalid JSON request body.';
    isOperational = true;
  }

  // Handle oversized request payload (body-parser PayloadTooLargeError)
  if (err.type === 'entity.too.large' || statusCode === 413) {
    statusCode = 413;
    message = 'Request payload exceeds the maximum allowed size.';
    isOperational = true;
  }

  // Handle PostgreSQL string truncation (VARCHAR length overflow)
  if (err.code === '22001') {
    statusCode = 400;
    isOperational = true;
    message = 'One or more input fields exceed the maximum allowed length.';
  }

  // Handle PostgreSQL numeric value out of range (e.g., > INT4 max 2147483647)
  if (err.code === '22003') {
    statusCode = 400;
    isOperational = true;
    message = 'A numeric input value is out of the allowed range.';
  }

  // Handle PostgreSQL invalid datetime format
  if (err.code === '22007') {
    statusCode = 400;
    isOperational = true;
    message = 'Invalid date or time format provided.';
  }

  // Handle PostgreSQL datetime field overflow (e.g., 2026-02-31)
  if (err.code === '22008') {
    statusCode = 400;
    isOperational = true;
    message = 'Date or time value is outside the valid calendar range.';
  }

  // Handle PostgreSQL invalid text representation (e.g., non-numeric/empty for numeric/int)
  if (err.code === '22P02') {
    statusCode = 400;
    isOperational = true;
    message = 'Invalid input format provided.';
  }

  // Handle PostgreSQL unique violation
  if (err.code === '23505') {
    statusCode = 409;
    isOperational = true;
    message = 'A record with that value already exists.';
    if (!isProduction && err.detail) {
      const match = err.detail.match(/\((.+?)\)/);
      if (match) {
        message = `Duplicate value for field: ${match[1]}`;
      }
    }
  }

  // Handle PostgreSQL foreign key violation
  if (err.code === '23503') {
    statusCode = 400;
    isOperational = true;
    message = 'Referenced record does not exist.';
  }

  // Handle PostgreSQL check constraint violation
  if (err.code === '23514') {
    statusCode = 400;
    isOperational = true;
    message = 'Invalid value provided. Check constraint violated.';
    if (err.constraint === 'check_dates') {
      message = 'Check-out date must be after check-in date.';
    }
  }

  // Handle PostgreSQL exclusion constraint violation (e.g., btree_gist room overlap)
  if (err.code === '23P01') {
    statusCode = 409;
    isOperational = true;
    safeCode = 'BOOKING_CONFLICT';
    message = 'Room is not available for the requested dates. A conflicting reservation already exists.';
  }

  // Handle PostgreSQL deadlock detected
  if (err.code === '40P01') {
    statusCode = 409;
    isOperational = true;
    message = 'A concurrent update conflict occurred. Please retry your request.';
  }

  // Never leak raw 5xx internal error messages or stack traces in production
  if (isProduction && (!isOperational || statusCode >= 500)) {
    message = 'Internal server error.';
  }

  // Safe server-side error logging (never log request body, tokens, or passwords)
  if (!isProduction) {
    console.error('Error:', {
      method: req.method,
      path: req.originalUrl,
      statusCode,
      message: err.message,
      code: err.code,
      stack: err.stack,
    });
  } else if (statusCode >= 500) {
    console.error('Server Error:', {
      method: req.method,
      path: req.originalUrl,
      statusCode,
      code: safeCode || 'INTERNAL_ERROR',
    });
  }

  const responseBody = {
    success: false,
    message,
  };

  if (safeCode) {
    responseBody.code = safeCode;
  } else if (!isProduction && err.code) {
    responseBody.code = err.code;
  }

  if (Array.isArray(err.errors) && err.errors.length > 0) {
    responseBody.errors = err.errors;
  }

  if (!isProduction && err.stack) {
    responseBody.stack = err.stack;
  }

  res.status(statusCode).json(responseBody);
};

module.exports = { AppError, errorHandler, SAFE_APP_ERROR_CODES };
