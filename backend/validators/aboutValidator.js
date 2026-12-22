/**
 * Input Validator for About Content
 * TENZAL Luxury Resort
 */

const { isPlainObject } = require('./commonValidator');

function validateAboutContent(data = {}) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { isValid: false, errors: ['Request body must be a JSON object.'] };
  }

  const { title, intro, content, status } = data;
  if (title === undefined && intro === undefined && content === undefined && status === undefined) {
    return { isValid: false, errors: ['At least one editable field (title, intro, content, or status) is required.'] };
  }

  if (title !== undefined) {
    if (typeof title !== 'string' || title.trim().length === 0 || title.trim().length > 150) {
      errors.push('Title must be a non-empty string up to 150 characters.');
    }
  }

  if (intro !== undefined) {
    if (typeof intro !== 'string' || intro.trim().length === 0 || intro.trim().length > 1000) {
      errors.push('Intro summary must be a non-empty string up to 1000 characters.');
    }
  }

  if (content !== undefined) {
    if (typeof content !== 'string' || content.trim().length === 0 || content.trim().length > 10000) {
      errors.push('About Us editorial content must be a non-empty string up to 10000 characters.');
    }
  }

  if (status !== undefined) {
    if (!['draft', 'published'].includes(status)) {
      errors.push("Status must be either 'draft' or 'published'.");
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

module.exports = {
  validateAboutContent,
};
