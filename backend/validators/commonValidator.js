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

/**
 * Strictly check whether a value represents a positive integer (no decimals, booleans, or trailing chars).
 */
function isStrictPositiveInt(value, { max = Number.MAX_SAFE_INTEGER } = {}) {
  if (typeof value === 'boolean' || value === null || value === undefined) return false;
  const str = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^[1-9]\d*$/.test(str)) return false;
  const parsed = Number(str);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= max;
}

/**
 * Strictly check whether a value represents a finite positive number (> 0).
 */
function isStrictPositiveNumber(value, { max = Number.MAX_SAFE_INTEGER } = {}) {
  if (typeof value === 'boolean' || value === null || value === undefined) return false;
  if (typeof value === 'string' && value.trim() === '') return false;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 && num <= max;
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
  isPlainObject,
  parsePositiveIntId,
  parsePagination,
  isStrictPositiveInt,
  isStrictPositiveNumber,
  isValidDateString,
  isSafeHttpUrl,
};
