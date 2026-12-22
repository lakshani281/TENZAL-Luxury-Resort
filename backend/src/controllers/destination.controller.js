const DestinationModel = require('../models/destination.model');
const {
  isPlainObject,
  extractQueryString,
  parsePositiveIntId,
  parsePagination,
  isStrictPositiveInt,
  isSafeHttpUrl,
} = require('../../validators/commonValidator');

function isPrivilegedCaller(req) {
  const role = String(req.user?.role || '').toLowerCase();
  return role === 'admin' || role === 'staff';
}

function validateDestinationFields(body, { isCreate = false } = {}) {
  const errors = [];
  if (!isPlainObject(body)) return ['Request body must be a JSON object.'];

  if (isCreate || body.name !== undefined) {
    if (!body.name || typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 150) {
      errors.push('Destination name is required (2 to 150 characters).');
    }
  }
  if (isCreate || body.category_id !== undefined) {
    if (!isStrictPositiveInt(body.category_id)) {
      errors.push('A valid positive integer category_id is required.');
    }
  }
  if (isCreate || body.location !== undefined) {
    if (!body.location || typeof body.location !== 'string' || body.location.trim().length < 2 || body.location.trim().length > 150) {
      errors.push('Location is required (2 to 150 characters).');
    }
  }
  if (isCreate || body.description !== undefined) {
    if (!body.description || typeof body.description !== 'string' || body.description.trim().length < 10 || body.description.length > 3000) {
      errors.push('Description is required (10 to 3000 characters).');
    }
  }
  if (isCreate || body.image_url !== undefined) {
    if (!isSafeHttpUrl(body.image_url, { maxLength: 1000 })) {
      errors.push('image_url must be a valid http:// or https:// URL.');
    }
  }
  if (isCreate || body.latitude !== undefined) {
    const lat = Number(body.latitude);
    if (body.latitude === '' || body.latitude === null || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      errors.push('latitude must be a valid number between -90 and 90.');
    }
  }
  if (isCreate || body.longitude !== undefined) {
    const lng = Number(body.longitude);
    if (body.longitude === '' || body.longitude === null || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      errors.push('longitude must be a valid number between -180 and 180.');
    }
  }
  if (body.is_active !== undefined && typeof body.is_active !== 'boolean') {
    errors.push('is_active must be a boolean.');
  }

  return errors;
}

/**
 * GET /api/destinations
 */
async function getDestinations(req, res, next) {
  try {
    let categoryId;
    const rawCat = req.query.categoryId !== undefined ? req.query.categoryId : req.query.category_id;
    if (rawCat !== undefined && String(rawCat).trim() !== '') {
      categoryId = parsePositiveIntId(rawCat, 'categoryId');
    }

    const categoryName = extractQueryString(req.query.category, 'category', { maxLength: 60 });
    const search = extractQueryString(req.query.search, 'search', { maxLength: 120 });
    const includeInactive =
      extractQueryString(req.query.all, 'all', { maxLength: 10 })?.toLowerCase() === 'true' &&
      isPrivilegedCaller(req);

    let pagination = null;
    if (req.query.page !== undefined || req.query.limit !== undefined) {
      pagination = parsePagination(req.query.page ?? '1', req.query.limit ?? '20');
    }

    const result = await DestinationModel.findAll({
      categoryId,
      categoryName,
      search,
      includeInactive,
      pagination,
    });

    if (pagination) {
      return res.status(200).json({
        success: true,
        count: result.items.length,
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        data: result.items,
      });
    }

    res.status(200).json({
      success: true,
      count: result.length,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/destinations/:id
 */
async function getDestinationById(req, res, next) {
  try {
    const destinationId = parsePositiveIntId(req.params.id, 'destination ID');
    const destination = await DestinationModel.findById(destinationId, {
      includeInactive: isPrivilegedCaller(req),
    });

    if (!destination) {
      return res.status(404).json({
        success: false,
        message: 'Destination not found.',
      });
    }

    res.status(200).json({
      success: true,
      data: destination,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/destinations/categories
 */
async function getDestinationCategories(_req, res, next) {
  try {
    const categories = await DestinationModel.findAllCategories();
    res.status(200).json({
      success: true,
      count: categories.length,
      data: categories,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/destinations/categories (Admin)
 */
async function createDestinationCategory(req, res, next) {
  try {
    if (!isPlainObject(req.body) || !req.body.name || typeof req.body.name !== 'string' || req.body.name.trim().length < 2 || req.body.name.trim().length > 50) {
      return res.status(400).json({
        success: false,
        message: 'Category name is required (2 to 50 characters).',
      });
    }
    const created = await DestinationModel.createCategory(req.body.name);
    res.status(201).json({
      success: true,
      message: 'Destination category created successfully.',
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/destinations (Admin/Staff)
 */
async function createDestination(req, res, next) {
  try {
    const errors = validateDestinationFields(req.body, { isCreate: true });
    if (errors.length > 0) {
      return res.status(400).json({ success: false, message: errors.join(' '), errors });
    }
    const created = await DestinationModel.create(req.body);
    res.status(201).json({
      success: true,
      message: 'Destination created successfully.',
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/destinations/:id (Admin/Staff)
 */
async function updateDestination(req, res, next) {
  try {
    const destinationId = parsePositiveIntId(req.params.id, 'destination ID');
    const errors = validateDestinationFields(req.body, { isCreate: false });
    if (errors.length > 0) {
      return res.status(400).json({ success: false, message: errors.join(' '), errors });
    }
    if (Object.keys(req.body).length === 0) {
      return res.status(400).json({ success: false, message: 'Provide at least one field to update.' });
    }
    const updated = await DestinationModel.update(destinationId, req.body);
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Destination not found.' });
    }
    res.status(200).json({
      success: true,
      message: 'Destination updated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/destinations/:id/status (Admin/Staff)
 */
async function updateDestinationStatus(req, res, next) {
  try {
    const destinationId = parsePositiveIntId(req.params.id, 'destination ID');
    if (!isPlainObject(req.body) || typeof req.body.is_active !== 'boolean') {
      return res.status(400).json({ success: false, message: 'is_active boolean is required.' });
    }
    const updated = await DestinationModel.updateStatus(destinationId, req.body.is_active);
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Destination not found.' });
    }
    res.status(200).json({
      success: true,
      message: `Destination ${updated.is_active ? 'activated' : 'deactivated'} successfully.`,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getDestinations,
  getDestinationById,
  getDestinationCategories,
  createDestinationCategory,
  createDestination,
  updateDestination,
  updateDestinationStatus,
};
