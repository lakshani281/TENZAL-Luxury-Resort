/**
 * Shared Input & Route Parameter Validation Helpers
 */

const { AppError } = require('../middleware/errorHandler');

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Strictly parse and validate a positive integer route/query ID.
 * Rejects non-numeric strings, zero, negative numbers, decimals, and trailing garbage.
 */
function parsePositiveIntId(rawId, label = 'ID') {
  const str = typeof rawId === 'number' ? String(rawId) : typeof rawId === 'string' ? rawId.trim() : '';
  if (!/^[1-9]\d*$/.test(str)) {
    throw new AppError(`Invalid ${label}. Must be a positive integer.`, 400);
  }
  const parsed = Number(str);
  if (!Number.isSafeInteger(parsed)) {
    throw new AppError(`Invalid ${label}. Must be a valid positive integer.`, 400);
  }
  return parsed;
}

/**
 * Validate pagination query parameters (page >= 1, 1 <= limit <= 100).
 */
function parsePagination(rawPage = '1', rawLimit = '20') {
  const pageStr = String(rawPage).trim();
  const limitStr = String(rawLimit).trim();

  if (!/^[1-9]\d*$/.test(pageStr)) {
    throw new AppError('Invalid page parameter. Must be a positive integer.', 400);
  }
  if (!/^[1-9]\d*$/.test(limitStr)) {
    throw new AppError('Invalid limit parameter. Must be a positive integer.', 400);
  }

  const page = Number(pageStr);
  const limit = Number(limitStr);

  if (limit > 100) {
    throw new AppError('Invalid limit parameter. Maximum allowed limit is 100.', 400);
  }

  return { page, limit };
}

module.exports = {
  isPlainObject,
  parsePositiveIntId,
  parsePagination,
};
