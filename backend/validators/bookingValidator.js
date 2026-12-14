const { AppError } = require('../middleware/errorHandler');
const { isPlainObject, isStrictPositiveInt, isValidDateString } = require('./commonValidator');

const VALID_STATUSES = ['pending', 'confirmed', 'cancelled', 'completed'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[\d\s+\-().]{6,25}$/;

/**
 * Validate booking creation payload.
 */
const validateCreateBooking = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const { room_id, user_id, guest_name, check_in, check_out } = req.body;
  const errors = [];

  if (room_id === undefined || room_id === null || room_id === '') {
    errors.push('Room ID is required.');
  } else if (!isStrictPositiveInt(room_id)) {
    errors.push('Room ID must be a valid positive integer.');
  }

  if (user_id !== undefined && user_id !== null && user_id !== '') {
    if (!isStrictPositiveInt(user_id)) {
      errors.push('User ID must be a valid positive integer.');
    }
  }

  if (!guest_name || typeof guest_name !== 'string' || guest_name.trim().length < 2 || guest_name.trim().length > 100) {
    errors.push('Guest name is required (2 to 100 characters).');
  }

  if (!check_in) {
    errors.push('Check-in date is required.');
  } else if (!isValidDateString(check_in)) {
    errors.push('Check-in date must be a valid calendar date in YYYY-MM-DD format.');
  }

  if (!check_out) {
    errors.push('Check-out date is required.');
  } else if (!isValidDateString(check_out)) {
    errors.push('Check-out date must be a valid calendar date in YYYY-MM-DD format.');
  }

  // Validate date logic
  if (check_in && check_out && isValidDateString(check_in) && isValidDateString(check_out)) {
    const checkInDate = new Date(check_in);
    const checkOutDate = new Date(check_out);
    if (checkOutDate <= checkInDate) {
      errors.push('Check-out date must be after check-in date.');
    }
  }

  if (req.body.guest_email !== undefined && req.body.guest_email !== null && req.body.guest_email !== '') {
    if (typeof req.body.guest_email !== 'string' || req.body.guest_email.length > 150 || !EMAIL_REGEX.test(req.body.guest_email.trim())) {
      errors.push('Guest email is not valid.');
    }
  }

  if (req.body.guest_phone !== undefined && req.body.guest_phone !== null && req.body.guest_phone !== '') {
    if (typeof req.body.guest_phone !== 'string' || !PHONE_REGEX.test(req.body.guest_phone.trim())) {
      errors.push('Guest phone number contains invalid characters.');
    }
  }

  if (req.body.guest_count !== undefined) {
    if (!isStrictPositiveInt(req.body.guest_count, { max: 20 })) {
      errors.push('Guest count must be a positive integer between 1 and 20.');
    }
  }

  if (req.body.status !== undefined && !VALID_STATUSES.includes(req.body.status)) {
    errors.push(`Status must be one of: ${VALID_STATUSES.join(', ')}.`);
  }

  if (req.body.notes !== undefined && req.body.notes !== null) {
    if (typeof req.body.notes !== 'string' || req.body.notes.length > 1000) {
      errors.push('Notes must be a string up to 1000 characters.');
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors.join(' '), 400));
  }

  next();
};

/**
 * Validate booking update payload.
 */
const validateUpdateBooking = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(new AppError('Request body must be a JSON object.', 400));
  }

  const errors = [];

  if (req.body.room_id !== undefined) {
    if (!isStrictPositiveInt(req.body.room_id)) {
      errors.push('Room ID must be a valid positive integer.');
    }
  }

  if (req.body.guest_name !== undefined) {
    if (typeof req.body.guest_name !== 'string' || req.body.guest_name.trim().length < 2 || req.body.guest_name.trim().length > 100) {
      errors.push('Guest name must be a string between 2 and 100 characters.');
    }
  }

  if (req.body.check_in !== undefined && !isValidDateString(req.body.check_in)) {
    errors.push('Check-in date must be a valid calendar date in YYYY-MM-DD format.');
  }

  if (req.body.check_out !== undefined && !isValidDateString(req.body.check_out)) {
    errors.push('Check-out date must be a valid calendar date in YYYY-MM-DD format.');
  }

  // If both dates are provided, validate ordering
  const checkIn = req.body.check_in;
  const checkOut = req.body.check_out;
  if (checkIn && checkOut && isValidDateString(checkIn) && isValidDateString(checkOut)) {
    if (new Date(checkOut) <= new Date(checkIn)) {
      errors.push('Check-out date must be after check-in date.');
    }
  }

  if (req.body.guest_email !== undefined && req.body.guest_email !== null && req.body.guest_email !== '') {
    if (typeof req.body.guest_email !== 'string' || req.body.guest_email.length > 150 || !EMAIL_REGEX.test(req.body.guest_email.trim())) {
      errors.push('Guest email is not valid.');
    }
  }

  if (req.body.guest_phone !== undefined && req.body.guest_phone !== null && req.body.guest_phone !== '') {
    if (typeof req.body.guest_phone !== 'string' || !PHONE_REGEX.test(req.body.guest_phone.trim())) {
      errors.push('Guest phone number contains invalid characters.');
    }
  }

  if (req.body.guest_count !== undefined) {
    if (!isStrictPositiveInt(req.body.guest_count, { max: 20 })) {
      errors.push('Guest count must be a positive integer between 1 and 20.');
    }
  }

  if (req.body.status !== undefined && !VALID_STATUSES.includes(req.body.status)) {
    errors.push(`Status must be one of: ${VALID_STATUSES.join(', ')}.`);
  }

  if (req.body.notes !== undefined && req.body.notes !== null) {
    if (typeof req.body.notes !== 'string' || req.body.notes.length > 1000) {
      errors.push('Notes must be a string up to 1000 characters.');
    }
  }

  if (errors.length > 0) {
    return next(new AppError(errors.join(' '), 400));
  }

  next();
};

/**
 * Validate booking status update.
 */
const validateBookingStatusUpdate = (req, _res, next) => {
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
  validateCreateBooking,
  validateUpdateBooking,
  validateBookingStatusUpdate,
};
