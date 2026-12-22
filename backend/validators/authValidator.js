/**
 * Input Validators for Authentication & Account Recovery endpoints
 * TENZAL Luxury Resort
 */

const { isPlainObject } = require('./commonValidator');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[\d\s+\-().]{6,25}$/;
const MAX_NAME_LEN = 100;
const MAX_EMAIL_LEN = 150;
const MAX_PASSWORD_LEN = 128;

function validatePasswordStrength(password, fieldLabel = 'Password', errors = []) {
  if (!password || typeof password !== 'string') {
    errors.push(`${fieldLabel} is required.`);
    return;
  }
  if (password.length < 8) {
    errors.push(`${fieldLabel} must be at least 8 characters long.`);
  }
  if (password.length > MAX_PASSWORD_LEN) {
    errors.push(`${fieldLabel} must not exceed ${MAX_PASSWORD_LEN} characters.`);
  }
  if (!/[A-Z]/.test(password)) {
    errors.push(`${fieldLabel} must include at least one uppercase letter.`);
  }
  if (!/[0-9]/.test(password)) {
    errors.push(`${fieldLabel} must include at least one number.`);
  }
}

function validateRegister(data = {}) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }

  const { name, email, password, phone, country, address } = data;

  if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > MAX_NAME_LEN) {
    errors.push(`Full name is required (2 to ${MAX_NAME_LEN} characters).`);
  }

  if (
    !email ||
    typeof email !== 'string' ||
    email.trim().length > MAX_EMAIL_LEN ||
    !EMAIL_REGEX.test(email.trim())
  ) {
    errors.push(`A valid email address (up to ${MAX_EMAIL_LEN} characters) is required.`);
  }

  validatePasswordStrength(password, 'Password', errors);

  if (phone !== undefined && phone !== null && phone !== '') {
    if (typeof phone !== 'string' || !PHONE_REGEX.test(phone.trim())) {
      errors.push('Phone number contains invalid characters.');
    }
  }

  if (country !== undefined && country !== null && country !== '') {
    if (typeof country !== 'string' || country.trim().length > 100) {
      errors.push('Country name must be a string up to 100 characters.');
    }
  }

  if (address !== undefined && address !== null && address !== '') {
    if (typeof address !== 'string' || address.trim().length > 300) {
      errors.push('Address must be a string up to 300 characters.');
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateLogin(data = {}) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }

  const { email, password } = data;

  if (
    !email ||
    typeof email !== 'string' ||
    email.trim().length > MAX_EMAIL_LEN ||
    !EMAIL_REGEX.test(email.trim())
  ) {
    errors.push('A valid email address is required.');
  }

  if (!password || typeof password !== 'string' || password.trim().length === 0) {
    errors.push('Password is required.');
  } else if (password.length > MAX_PASSWORD_LEN) {
    errors.push(`Password must not exceed ${MAX_PASSWORD_LEN} characters.`);
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateChangePassword(data = {}) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }

  const { currentPassword, newPassword, confirmPassword } = data;

  if (!currentPassword || typeof currentPassword !== 'string') {
    errors.push('Current password is required.');
  } else if (currentPassword.length > MAX_PASSWORD_LEN) {
    errors.push(`Current password must not exceed ${MAX_PASSWORD_LEN} characters.`);
  }

  validatePasswordStrength(newPassword, 'New password', errors);

  if (currentPassword && newPassword && currentPassword === newPassword) {
    errors.push('New password cannot be identical to your current password.');
  }

  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    errors.push('Password confirmation does not match the new password.');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

function validateForgotPassword(data = {}) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }
  const { email } = data;
  if (
    !email ||
    typeof email !== 'string' ||
    email.trim().length > MAX_EMAIL_LEN ||
    !EMAIL_REGEX.test(email.trim())
  ) {
    errors.push('A valid email address is required.');
  }
  return { isValid: errors.length === 0, errors };
}

function validateResetPassword(data = {}) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }
  const { token, newPassword, confirmPassword } = data;

  if (!token || typeof token !== 'string' || token.trim().length < 20 || token.trim().length > 256) {
    errors.push('A valid password reset token is required.');
  }

  validatePasswordStrength(newPassword, 'New password', errors);

  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    errors.push('Password confirmation does not match the new password.');
  }

  return { isValid: errors.length === 0, errors };
}

function validateVerifyEmail(data = {}) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }
  const { token } = data;
  if (!token || typeof token !== 'string' || token.trim().length < 20 || token.trim().length > 256) {
    errors.push('A valid verification token is required.');
  }
  return { isValid: errors.length === 0, errors };
}

module.exports = {
  validateRegister,
  validateLogin,
  validateChangePassword,
  validateForgotPassword,
  validateResetPassword,
  validateVerifyEmail,
  MAX_PASSWORD_LEN,
};
