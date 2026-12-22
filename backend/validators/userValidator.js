/**
 * Input Validators for User & Profile Management
 * TENZAL Luxury Resort
 */

const { isPlainObject, isSafeHttpUrl, isValidDateString } = require('./commonValidator');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[\d\s+\-().]{6,25}$/;
const VALID_ROLES = ['admin', 'staff', 'guest'];
const ADMIN_UPDATE_ALLOWED_FIELDS = ['name', 'email', 'role', 'phone', 'country', 'address', 'is_active'];
const MAX_EMAIL_LEN = 150;

function validateUpdateProfile(data) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }

  const { name, phone, country, address, date_of_birth, avatar_url } = data;

  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      errors.push('Full name must be a string between 2 and 100 characters.');
    }
  }

  if (phone !== undefined && phone !== null) {
    if (typeof phone !== 'string') {
      errors.push('Phone number must be a string.');
    } else if (phone.trim() !== '' && !PHONE_REGEX.test(phone.trim())) {
      errors.push('Phone number contains invalid characters.');
    }
  }

  if (country !== undefined && country !== null) {
    if (typeof country !== 'string' || country.length > 100) {
      errors.push('Country name must be a string under 100 characters.');
    }
  }

  if (address !== undefined && address !== null) {
    if (typeof address !== 'string' || address.length > 300) {
      errors.push('Address must be a string under 300 characters.');
    }
  }

  if (avatar_url !== undefined && avatar_url !== null && avatar_url !== '') {
    if (typeof avatar_url !== 'string' || !isSafeHttpUrl(avatar_url, { maxLength: 500 })) {
      errors.push('Avatar URL must be a valid http:// or https:// URL under 500 characters.');
    }
  }

  if (date_of_birth !== undefined && date_of_birth !== null) {
    if (typeof date_of_birth !== 'string') {
      errors.push('Date of birth must be a date string (YYYY-MM-DD).');
    } else if (date_of_birth.trim() !== '') {
      if (!isValidDateString(date_of_birth)) {
        errors.push('Date of birth must be a valid date (YYYY-MM-DD).');
      } else if (new Date(date_of_birth) > new Date()) {
        errors.push('Date of birth cannot be in the future.');
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateCreateUser(data) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }

  const { name, email, password, role, phone, country, address } = data;

  if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
    errors.push('Full name is required (2 to 100 characters).');
  }

  if (
    !email ||
    typeof email !== 'string' ||
    email.trim().length > MAX_EMAIL_LEN ||
    !EMAIL_REGEX.test(email.trim())
  ) {
    errors.push(`A valid email address (up to ${MAX_EMAIL_LEN} characters) is required.`);
  }

  if (!password || typeof password !== 'string' || password.length < 8 || password.length > 128) {
    errors.push('Password must be between 8 and 128 characters long.');
  } else {
    if (!/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter.');
    }
    if (!/[0-9]/.test(password)) {
      errors.push('Password must contain at least one numeric digit.');
    }
  }

  if (role !== undefined) {
    if (typeof role !== 'string' || !VALID_ROLES.includes(role.trim().toLowerCase())) {
      errors.push(`Role must be one of: ${VALID_ROLES.join(', ')}.`);
    }
  }

  if (phone !== undefined && phone !== null && phone !== '') {
    if (typeof phone !== 'string' || !PHONE_REGEX.test(phone.trim())) {
      errors.push('Phone number contains invalid characters.');
    }
  }

  if (country !== undefined && country !== null && country !== '') {
    if (typeof country !== 'string' || country.length > 100) {
      errors.push('Country name must be a string under 100 characters.');
    }
  }

  if (address !== undefined && address !== null && address !== '') {
    if (typeof address !== 'string' || address.length > 300) {
      errors.push('Address must be a string under 300 characters.');
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateAdminUpdateUser(data) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }

  const keys = Object.keys(data);
  if (keys.length === 0) {
    return { isValid: false, errors: ['Request body must contain at least one editable field.'] };
  }

  const unexpectedFields = keys.filter((k) => !ADMIN_UPDATE_ALLOWED_FIELDS.includes(k));
  if (unexpectedFields.length > 0) {
    errors.push(`Unexpected or disallowed fields: ${unexpectedFields.join(', ')}.`);
  }

  const { name, email, role, phone, country, address, is_active } = data;

  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      errors.push('Full name must be a string between 2 and 100 characters.');
    }
  }

  if (email !== undefined) {
    if (
      typeof email !== 'string' ||
      email.trim().length > MAX_EMAIL_LEN ||
      !EMAIL_REGEX.test(email.trim())
    ) {
      errors.push(`Email must be a valid email address (up to ${MAX_EMAIL_LEN} characters).`);
    }
  }

  if (role !== undefined) {
    if (typeof role !== 'string' || !VALID_ROLES.includes(role.trim().toLowerCase())) {
      errors.push(`Role must be one of: ${VALID_ROLES.join(', ')}.`);
    }
  }

  if (is_active !== undefined && typeof is_active !== 'boolean') {
    errors.push('is_active must be a boolean value (true or false).');
  }

  if (phone !== undefined && phone !== null) {
    if (typeof phone !== 'string') {
      errors.push('Phone number must be a string.');
    } else if (phone.trim() !== '' && !PHONE_REGEX.test(phone.trim())) {
      errors.push('Phone number contains invalid characters.');
    }
  }

  if (country !== undefined && country !== null) {
    if (typeof country !== 'string' || country.length > 100) {
      errors.push('Country name must be a string under 100 characters.');
    }
  }

  if (address !== undefined && address !== null) {
    if (typeof address !== 'string' || address.length > 300) {
      errors.push('Address must be a string under 300 characters.');
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateRoleUpdate(data) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }

  const { role } = data;
  if (!role || typeof role !== 'string' || !VALID_ROLES.includes(role.trim().toLowerCase())) {
    errors.push(`Role must be one of: ${VALID_ROLES.join(', ')}.`);
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateStatusUpdate(data) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }

  const { is_active } = data;
  if (typeof is_active !== 'boolean') {
    errors.push('is_active must be a boolean value (true or false).');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

module.exports = {
  validateUpdateProfile,
  validateCreateUser,
  validateAdminUpdateUser,
  validateRoleUpdate,
  validateStatusUpdate,
};
