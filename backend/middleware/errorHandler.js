/**
 * Global error handling middleware for Express.
 * Catches all errors thrown or passed via next(err).
 * Never exposes stack traces, credentials, or internal SQL details in production.
 */

class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

const errorHandler = (err, req, res, _next) => {
  const isProduction = process.env.NODE_ENV === 'production';

  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal Server Error';
  let isOperational = Boolean(err.isOperational || (statusCode >= 400 && statusCode < 500));

  // Handle malformed JSON request bodies cleanly
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    message = 'Invalid JSON request body.';
    isOperational = true;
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
      code: err.code || 'INTERNAL_ERROR',
    });
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(!isProduction && err.code && { code: err.code }),
    ...(!isProduction && { stack: err.stack }),
  });
};

module.exports = { AppError, errorHandler };
