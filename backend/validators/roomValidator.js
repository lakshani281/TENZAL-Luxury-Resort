const { AppError } = require('../middleware/errorHandler');
const {
  isPlainObject,
  isStrictPositiveInt,
  isStrictPositiveNumber,
  isSafeHttpUrl,
} = require('./commonValidator');

const VALID_STATUSES = ['active', 'inactive', 'maintenance'];

function isValidRoomNumber(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return false;
  const trimmed = String(value).trim();
  return trimmed.length >= 1 && trimmed.length <= 10;
}

/**
 * Validate room creation payload.
 */
const validateCreateRoom = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const { room_number, name, price_per_night, type, description, notes } = req.body;
  const errors = [];

  if (room_number === undefined || room_number === null || !isValidRoomNumber(room_number)) {
    errors.push('Room number is required (1 to 10 characters).');
  }

  if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
    errors.push('Room name is required (2 to 100 characters).');
  }

  if (type !== undefined && type !== null) {
    if (typeof type !== 'string' || type.trim().length === 0 || type.trim().length > 50) {
      errors.push('Room type must be a non-empty string up to 50 characters.');
    }
  }

  if (description !== undefined && description !== null) {
    if (typeof description !== 'string' || description.length > 2000) {
      errors.push('Room description must be a string up to 2000 characters.');
    }
  }

  if (notes !== undefined && notes !== null) {
    if (typeof notes !== 'string' || notes.length > 1000) {
      errors.push('Room notes must be a string up to 1000 characters.');
    }
  }

  if (price_per_night === undefined || price_per_night === null) {
    errors.push('Price per night is required.');
  } else if (!isStrictPositiveNumber(price_per_night, { max: 10000000 })) {
    errors.push('Price per night must be a positive number.');
  }

  if (req.body.capacity !== undefined) {
    if (!isStrictPositiveInt(req.body.capacity, { max: 50 })) {
      errors.push('Capacity must be a positive integer between 1 and 50.');
    }
  }

  if (req.body.size_sqm !== undefined && req.body.size_sqm !== null && req.body.size_sqm !== '') {
    if (!isStrictPositiveNumber(req.body.size_sqm, { max: 10000 })) {
      errors.push('Size must be a positive number.');
    }
  }

  if (req.body.image_url !== undefined && req.body.image_url !== null && req.body.image_url !== '') {
    if (!isSafeHttpUrl(req.body.image_url, { maxLength: 1000 })) {
      errors.push('Image URL must be a valid http:// or https:// URL.');
    }
  }

  if (req.body.status !== undefined && !VALID_STATUSES.includes(req.body.status)) {
    errors.push(`Status must be one of: ${VALID_STATUSES.join(', ')}.`);
  }

  if (req.body.amenities !== undefined && req.body.amenities !== null) {
    if (
      !Array.isArray(req.body.amenities) ||
      req.body.amenities.length > 30 ||
      !req.body.amenities.every((a) => typeof a === 'string' && a.trim().length > 0 && a.length <= 100)
    ) {
      errors.push('Amenities must be an array of up to 30 non-empty strings.');
    }
  }

  if (errors.length > 0) {
    const err = new AppError(errors.join(' '), 400);
    err.errors = errors;
    return next(err);
  }

  next();
};

/**
 * Validate room update payload.
 */
const validateUpdateRoom = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const errors = [];

  if (req.body.room_number !== undefined) {
    if (!isValidRoomNumber(req.body.room_number)) {
      errors.push('Room number must be between 1 and 10 characters.');
    }
  }

  if (req.body.name !== undefined) {
    if (typeof req.body.name !== 'string' || req.body.name.trim().length < 2 || req.body.name.trim().length > 100) {
      errors.push('Room name must be between 2 and 100 characters.');
    }
  }

  if (req.body.type !== undefined && req.body.type !== null) {
    if (typeof req.body.type !== 'string' || req.body.type.trim().length === 0 || req.body.type.trim().length > 50) {
      errors.push('Room type must be a non-empty string up to 50 characters.');
    }
  }

  if (req.body.description !== undefined && req.body.description !== null) {
    if (typeof req.body.description !== 'string' || req.body.description.length > 2000) {
      errors.push('Room description must be a string up to 2000 characters.');
    }
  }

  if (req.body.notes !== undefined && req.body.notes !== null) {
    if (typeof req.body.notes !== 'string' || req.body.notes.length > 1000) {
      errors.push('Room notes must be a string up to 1000 characters.');
    }
  }

  if (req.body.price_per_night !== undefined) {
    if (!isStrictPositiveNumber(req.body.price_per_night, { max: 10000000 })) {
      errors.push('Price per night must be a positive number.');
    }
  }

  if (req.body.capacity !== undefined) {
    if (!isStrictPositiveInt(req.body.capacity, { max: 50 })) {
      errors.push('Capacity must be a positive integer between 1 and 50.');
    }
  }

  if (req.body.size_sqm !== undefined && req.body.size_sqm !== null && req.body.size_sqm !== '') {
    if (!isStrictPositiveNumber(req.body.size_sqm, { max: 10000 })) {
      errors.push('Size must be a positive number.');
    }
  }

  if (req.body.image_url !== undefined && req.body.image_url !== null && req.body.image_url !== '') {
    if (!isSafeHttpUrl(req.body.image_url, { maxLength: 1000 })) {
      errors.push('Image URL must be a valid http:// or https:// URL.');
    }
  }

  if (req.body.status !== undefined && !VALID_STATUSES.includes(req.body.status)) {
    errors.push(`Status must be one of: ${VALID_STATUSES.join(', ')}.`);
  }

  if (req.body.amenities !== undefined && req.body.amenities !== null) {
    if (
      !Array.isArray(req.body.amenities) ||
      req.body.amenities.length > 30 ||
      !req.body.amenities.every((a) => typeof a === 'string' && a.trim().length > 0 && a.length <= 100)
    ) {
      errors.push('Amenities must be an array of up to 30 non-empty strings.');
    }
  }

  if (errors.length > 0) {
    const err = new AppError(errors.join(' '), 400);
    err.errors = errors;
    return next(err);
  }

  next();
};

/**
 * Validate room status update.
 */
const validateStatusUpdate = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const { status } = req.body;

  if (!status || typeof status !== 'string') {
    return next(new AppError('Status is required.', 400));
  }

  if (!VALID_STATUSES.includes(status)) {
    return next(new AppError(`Status must be one of: ${VALID_STATUSES.join(', ')}.`, 400));
  }

  next();
};

module.exports = {
  validateCreateRoom,
  validateUpdateRoom,
  validateStatusUpdate,
};
