/**
 * Shared Input & Route Parameter Validation Helpers
 */

const { AppError } = require('../middleware/errorHandler');

// PostgreSQL signed 32-bit INT4 upper bound (SERIAL / INTEGER PKs)
const PG_INT4_MAX = 2147483647;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Safely extract a single string query parameter, defending against HTTP Parameter Pollution
 * (?param=a&param=b produces an Array in Express).
 * Rejects arrays with HTTP 400 when strict=true, or returns undefined/string safely.
 */
function extractQueryString(rawValue, label = 'parameter', { maxLength = 200, strict = true } = {}) {
  if (rawValue === undefined || rawValue === null) {
    return undefined;
  }
  if (Array.isArray(rawValue)) {
    if (strict) {
      throw new AppError(`Duplicate or invalid query ${label}. Expected a single string value.`, 400);
    }
    rawValue = rawValue[0];
  }
  if (typeof rawValue !== 'string') {
    throw new AppError(`Invalid query ${label}. Must be a string.`, 400);
  }
  const trimmed = rawValue.trim();
  if (trimmed.length > maxLength) {
    throw new AppError(`Query ${label} exceeds maximum length of ${maxLength} characters.`, 400);
  }
  return trimmed === '' ? undefined : trimmed;
}

/**
 * Escape SQL LIKE/ILIKE wildcard characters (%, _, \) so user search text matches literally.
 */
function escapeLikePattern(value) {
  return String(value || '').replace(/[\\%_]/g, '\\$&');
}

/**
 * Strictly parse and validate a positive PostgreSQL INT4 route/query ID (1 .. 2147483647).
 * Rejects arrays (HPP), non-numeric strings, zero, negative numbers, decimals, and > INT4 max.
 */
function parsePositiveIntId(rawId, label = 'ID', { max = PG_INT4_MAX } = {}) {
  if (Array.isArray(rawId)) {
    throw new AppError(`Invalid ${label}. Duplicate parameter values are not allowed.`, 400);
  }
  const str = typeof rawId === 'number' ? String(rawId) : typeof rawId === 'string' ? rawId.trim() : '';
  if (!/^[1-9]\d*$/.test(str)) {
    throw new AppError(`Invalid ${label}. Must be a positive integer.`, 400);
  }
  const parsed = Number(str);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    throw new AppError(`Invalid ${label}. Must be a valid positive integer within range.`, 400);
  }
  return parsed;
}

/**
 * Validate pagination query parameters (page >= 1, 1 <= limit <= maxLimit).
 * Rejects HPP arrays and out-of-range values with HTTP 400.
 */
function parsePagination(rawPage = '1', rawLimit = '20', { maxLimit = 100 } = {}) {
  if (Array.isArray(rawPage)) {
    throw new AppError('Invalid page parameter. Duplicate parameter values are not allowed.', 400);
  }
  if (Array.isArray(rawLimit)) {
    throw new AppError('Invalid limit parameter. Duplicate parameter values are not allowed.', 400);
  }

  const pageStr = String(rawPage ?? '1').trim();
  const limitStr = String(rawLimit ?? '20').trim();

  if (!/^[1-9]\d*$/.test(pageStr)) {
    throw new AppError('Invalid page parameter. Must be a positive integer.', 400);
  }
  if (!/^[1-9]\d*$/.test(limitStr)) {
    throw new AppError('Invalid limit parameter. Must be a positive integer.', 400);
  }

  const page = Number(pageStr);
  const limit = Number(limitStr);

  if (!Number.isSafeInteger(page) || page > 1000000) {
    throw new AppError('Invalid page parameter. Value is out of range.', 400);
  }
  if (!Number.isSafeInteger(limit) || limit > maxLimit) {
    throw new AppError(`Invalid limit parameter. Maximum allowed limit is ${maxLimit}.`, 400);
  }

  return { page, limit };
}

/**
 * Strictly check whether a value represents a positive integer within PostgreSQL INT4 bounds.
 */
function isStrictPositiveInt(value, { max = PG_INT4_MAX } = {}) {
  if (typeof value === 'boolean' || value === null || value === undefined || Array.isArray(value)) {
    return false;
  }
  const str = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^[1-9]\d*$/.test(str)) return false;
  const parsed = Number(str);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= max;
}

/**
 * Strictly check whether a value represents a finite positive number (> 0).
 */
function isStrictPositiveNumber(value, { max = Number.MAX_SAFE_INTEGER } = {}) {
  if (typeof value === 'boolean' || value === null || value === undefined || Array.isArray(value)) {
    return false;
  }
  if (typeof value === 'string' && value.trim() === '') return false;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 && num <= max;
}

/**
 * Strictly check whether a value represents a finite non-negative number (>= 0).
 */
function isStrictNonNegativeNumber(value, { max = Number.MAX_SAFE_INTEGER } = {}) {
  if (typeof value === 'boolean' || value === null || value === undefined || Array.isArray(value)) {
    return false;
  }
  if (typeof value === 'string' && value.trim() === '') return false;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 && num <= max;
}

/**
 * Strictly validate an ISO calendar date string (YYYY-MM-DD) including real calendar bounds
 * (rejects non-existent dates such as 2026-02-31).
 */
function isValidDateString(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    !Number.isNaN(date.getTime()) &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Validate that a URL string uses strictly http: or https: scheme.
 * Rejects javascript:, data:, vbscript:, file:, and malformed URLs.
 */
function isSafeHttpUrl(value, { maxLength = 500 } = {}) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

module.exports = {
  PG_INT4_MAX,
  isPlainObject,
  extractQueryString,
  escapeLikePattern,
  parsePositiveIntId,
  parsePagination,
  isStrictPositiveInt,
  isStrictPositiveNumber,
  isStrictNonNegativeNumber,
  isValidDateString,
  isSafeHttpUrl,
};
