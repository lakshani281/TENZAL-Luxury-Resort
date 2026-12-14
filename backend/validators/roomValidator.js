const { AppError } = require('../middleware/errorHandler');
const {
  isPlainObject,
  isStrictPositiveInt,
  isStrictPositiveNumber,
  isSafeHttpUrl,
} = require('./commonValidator');

const VALID_STATUSES = ['active', 'inactive', 'maintenance'];

/**
 * Validate room creation payload.
 */
const validateCreateRoom = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const { room_number, name, price_per_night } = req.body;
  const errors = [];

  if (!room_number || !room_number.toString().trim() || room_number.toString().trim().length > 10) {
    errors.push('Room number is required (1 to 10 characters).');
  }

  if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
    errors.push('Room name is required (2 to 100 characters).');
  }

  if (price_per_night === undefined || price_per_night === null) {
    errors.push('Price per night is required.');
  } else if (!isStrictPositiveNumber(price_per_night, { max: 1000000 })) {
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
    if (!Array.isArray(req.body.amenities) || !req.body.amenities.every((a) => typeof a === 'string')) {
      errors.push('Amenities must be an array of strings.');
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors.join(' '), 400));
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
    if (!req.body.room_number.toString().trim() || req.body.room_number.toString().trim().length > 10) {
      errors.push('Room number must be between 1 and 10 characters.');
    }
  }

  if (req.body.name !== undefined) {
    if (typeof req.body.name !== 'string' || req.body.name.trim().length < 2 || req.body.name.trim().length > 100) {
      errors.push('Room name must be between 2 and 100 characters.');
    }
  }

  if (req.body.price_per_night !== undefined) {
    if (!isStrictPositiveNumber(req.body.price_per_night, { max: 1000000 })) {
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
    if (!Array.isArray(req.body.amenities) || !req.body.amenities.every((a) => typeof a === 'string')) {
      errors.push('Amenities must be an array of strings.');
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors.join(' '), 400));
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
