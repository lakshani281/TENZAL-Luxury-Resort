const Category = require('../models/category.model');
const FoodItem = require('../models/foodItem.model');
const Order = require('../models/order.model');
const db = require('../../config/db');
const { getResortTodayIso } = require('../../config/envConfig');
const {
  PG_INT4_MAX,
  isPlainObject,
  extractQueryString,
  parsePositiveIntId,
  parsePagination,
  isStrictPositiveInt,
  isStrictNonNegativeNumber,
  isValidDateString,
  isSafeHttpUrl,
} = require('../../validators/commonValidator');

const MAX_ORDER_ITEMS_ARRAY = 50;
const ALLOWED_STAFF_TARGET_STATUSES = Object.freeze([
  'In Kitchen',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
]);

function isPrivilegedCaller(req) {
  const role = String(req.user?.role || '').toLowerCase();
  return role === 'admin' || role === 'staff';
}

function normalizeFoodId(raw, label) {
  const parsed = parsePositiveIntId(raw, label, { max: PG_INT4_MAX });
  return parsed;
}

// =============================================================================
// 1. CATEGORIES (Public Read + Admin CRUD)
// =============================================================================

async function getCategories(req, res, next) {
  try {
    const rawAll = extractQueryString(req.query.all, 'all', { maxLength: 10 });
    const includeInactive = rawAll?.toLowerCase() === 'true' && isPrivilegedCaller(req);
    const categories = await Category.findAll({ includeInactive });

    return res.status(200).json({
      status: 'success',
      success: true,
      count: categories.length,
      data: categories,
    });
  } catch (error) {
    next(error);
  }
}

async function createCategory(req, res, next) {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({ status: 'error', success: false, message: 'Request body must be a JSON object.' });
    }
    const { name, slug, description, display_order = 0, is_active = true } = req.body;
    const errors = [];

    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 50) {
      errors.push('Category name is required (2 to 50 characters).');
    }
    if (slug !== undefined && slug !== null && String(slug).trim() !== '') {
      const cleaned = Category.slugifyCategory(slug);
      if (!/^[a-z0-9-]+$/.test(cleaned)) {
        errors.push('Category slug must contain lowercase letters, numbers, and hyphens only.');
      }
    }
    if (description !== undefined && description !== null && (typeof description !== 'string' || description.length > 500)) {
      errors.push('Category description must be a string up to 500 characters.');
    }
    if (display_order !== undefined && (!Number.isInteger(Number(display_order)) || Number(display_order) < 0 || Number(display_order) > 10000)) {
      errors.push('display_order must be an integer between 0 and 10000.');
    }
    if (is_active !== undefined && typeof is_active !== 'boolean') {
      errors.push('is_active must be a boolean.');
    }

    if (errors.length > 0) {
      return res.status(400).json({ status: 'error', success: false, message: errors.join(' '), errors });
    }

    const created = await Category.create({ name, slug, description, display_order, is_active });
    return res.status(201).json({
      status: 'success',
      success: true,
      message: 'Food category created successfully.',
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

async function updateCategory(req, res, next) {
  try {
    const categoryId = normalizeFoodId(req.params.id, 'category ID');
    if (!isPlainObject(req.body) || Object.keys(req.body).length === 0) {
      return res.status(400).json({ status: 'error', success: false, message: 'Request body must include at least one field to update.' });
    }

    const { name, slug, description, display_order, is_active } = req.body;
    const errors = [];
    if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 50)) {
      errors.push('Category name must be 2 to 50 characters.');
    }
    if (slug !== undefined && (typeof slug !== 'string' || !/^[a-z0-9-]+$/.test(Category.slugifyCategory(slug)))) {
      errors.push('Category slug must contain lowercase letters, numbers, and hyphens only.');
    }
    if (description !== undefined && description !== null && (typeof description !== 'string' || description.length > 500)) {
      errors.push('Category description must be a string up to 500 characters.');
    }
    if (display_order !== undefined && (!Number.isInteger(Number(display_order)) || Number(display_order) < 0 || Number(display_order) > 10000)) {
      errors.push('display_order must be an integer between 0 and 10000.');
    }
    if (is_active !== undefined && typeof is_active !== 'boolean') {
      errors.push('is_active must be a boolean.');
    }

    if (errors.length > 0) {
      return res.status(400).json({ status: 'error', success: false, message: errors.join(' '), errors });
    }

    const updated = await Category.update(categoryId, { name, slug, description, display_order, is_active });
    if (!updated) {
      return res.status(404).json({ status: 'error', success: false, message: `Food category ${categoryId} not found.` });
    }

    return res.status(200).json({
      status: 'success',
      success: true,
      message: 'Food category updated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

async function updateCategoryStatus(req, res, next) {
  try {
    const categoryId = normalizeFoodId(req.params.id, 'category ID');
    if (!isPlainObject(req.body) || typeof req.body.is_active !== 'boolean') {
      return res.status(400).json({ status: 'error', success: false, message: 'is_active boolean is required.' });
    }

    const updated = await Category.updateStatus(categoryId, req.body.is_active);
    if (!updated) {
      return res.status(404).json({ status: 'error', success: false, message: `Food category ${categoryId} not found.` });
    }

    return res.status(200).json({
      status: 'success',
      success: true,
      message: `Category ${updated.is_active ? 'activated' : 'deactivated'} successfully.`,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

// =============================================================================
// 2. FOOD ITEMS & DAILY SPECIALS (Public Read + Admin/Staff CRUD)
// =============================================================================

async function getFoodItems(req, res, next) {
  try {
    let categoryId;
    if (req.query.category_id !== undefined) {
      categoryId = normalizeFoodId(req.query.category_id, 'category_id');
    }

    const categorySlug = extractQueryString(req.query.category_slug, 'category_slug', { maxLength: 60 });

    let available = 'true';
    const rawAvail = extractQueryString(req.query.available, 'available', { maxLength: 10 });
    if (rawAvail !== undefined) {
      const lower = rawAvail.toLowerCase();
      if (!['true', 'false', 'all'].includes(lower)) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: "Invalid available parameter. Allowed values are 'true', 'false', or 'all'.",
        });
      }
      available = lower;
    }

    const rawSearch = req.query.search !== undefined ? req.query.search : req.query.q;
    const search = extractQueryString(rawSearch, 'search', { maxLength: 120 });

    const includeInactiveCategories =
      extractQueryString(req.query.include_inactive_categories, 'include_inactive_categories', { maxLength: 10 })?.toLowerCase() === 'true' &&
      isPrivilegedCaller(req);

    const onlySpecials =
      extractQueryString(req.query.special, 'special', { maxLength: 10 })?.toLowerCase() === 'true';

    let pagination = null;
    if (req.query.page !== undefined || req.query.limit !== undefined) {
      pagination = parsePagination(req.query.page ?? '1', req.query.limit ?? '20');
    }

    const result = await FoodItem.findAll({
      categoryId,
      categorySlug,
      available,
      search,
      includeInactiveCategories,
      onlySpecials,
      pagination,
    });

    if (pagination) {
      return res.status(200).json({
        status: 'success',
        success: true,
        count: result.items.length,
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        data: result.items,
      });
    }

    return res.status(200).json({
      status: 'success',
      success: true,
      count: result.length,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

async function getFoodItemById(req, res, next) {
  try {
    const parsedId = normalizeFoodId(req.params.id, 'food item ID');
    const item = await FoodItem.findById(parsedId, {
      includeInactiveCategories: isPrivilegedCaller(req),
    });

    if (!item) {
      return res.status(404).json({
        status: 'error',
        success: false,
        message: `Food item with ID ${parsedId} not found.`,
      });
    }

    return res.status(200).json({
      status: 'success',
      success: true,
      data: item,
    });
  } catch (error) {
    next(error);
  }
}

async function getDailySpecials(req, res, next) {
  try {
    let categoryId;
    if (req.query.category_id !== undefined) {
      categoryId = normalizeFoodId(req.query.category_id, 'category_id');
    }
    const categorySlug = extractQueryString(req.query.category_slug, 'category_slug', { maxLength: 60 });

    const specials = await FoodItem.findDailySpecials({ categoryId, categorySlug });
    return res.status(200).json({
      status: 'success',
      success: true,
      count: specials.length,
      data: specials,
    });
  } catch (error) {
    next(error);
  }
}

function validateFoodItemFields(body, { isCreate = false } = {}) {
  const errors = [];
  if (!isPlainObject(body)) {
    return ['Request body must be a JSON object.'];
  }

  if (isCreate || body.category_id !== undefined) {
    if (!isStrictPositiveInt(body.category_id)) {
      errors.push('A valid positive integer category_id is required.');
    }
  }

  if (isCreate || body.name !== undefined) {
    if (!body.name || typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 150) {
      errors.push('Item name is required (2 to 150 characters).');
    }
  }

  if (body.subtitle !== undefined && body.subtitle !== null) {
    if (typeof body.subtitle !== 'string' || body.subtitle.length > 255) {
      errors.push('Subtitle must be a string up to 255 characters.');
    }
  }

  if (isCreate || body.description !== undefined) {
    if (!body.description || typeof body.description !== 'string' || body.description.trim().length < 2 || body.description.length > 2000) {
      errors.push('Item description is required (2 to 2000 characters).');
    }
  }

  if (isCreate || body.price !== undefined) {
    if (!isStrictNonNegativeNumber(body.price, { max: 10000000 })) {
      errors.push('Price must be a valid non-negative number.');
    }
  }

  if (body.prep_time_minutes !== undefined) {
    if (!isStrictPositiveInt(body.prep_time_minutes, { max: 240 })) {
      errors.push('prep_time_minutes must be an integer between 1 and 240.');
    }
  }

  if (isCreate || body.image_url !== undefined) {
    if (!isSafeHttpUrl(body.image_url, { maxLength: 500 })) {
      errors.push('image_url must be a valid http:// or https:// URL (up to 500 characters).');
    }
  }

  if (body.is_available !== undefined && typeof body.is_available !== 'boolean') {
    errors.push('is_available must be a boolean.');
  }
  if (body.is_special !== undefined && typeof body.is_special !== 'boolean') {
    errors.push('is_special must be a boolean.');
  }
  if (body.special_badge !== undefined && body.special_badge !== null) {
    if (typeof body.special_badge !== 'string' || body.special_badge.length > 50) {
      errors.push('special_badge must be a string up to 50 characters.');
    }
  }

  if (body.special_start_at !== undefined && body.special_start_at !== null && body.special_start_at !== '') {
    if (Number.isNaN(Date.parse(body.special_start_at))) {
      errors.push('special_start_at must be a valid ISO timestamp.');
    }
  }
  if (body.special_end_at !== undefined && body.special_end_at !== null && body.special_end_at !== '') {
    if (Number.isNaN(Date.parse(body.special_end_at))) {
      errors.push('special_end_at must be a valid ISO timestamp.');
    }
  }
  if (
    body.special_start_at &&
    body.special_end_at &&
    !Number.isNaN(Date.parse(body.special_start_at)) &&
    !Number.isNaN(Date.parse(body.special_end_at)) &&
    new Date(body.special_end_at) < new Date(body.special_start_at)
  ) {
    errors.push('special_end_at must be on or after special_start_at.');
  }

  if (body.ingredients !== undefined && body.ingredients !== null) {
    if (
      !Array.isArray(body.ingredients) ||
      body.ingredients.length > 40 ||
      !body.ingredients.every((s) => typeof s === 'string' && s.trim().length > 0 && s.length <= 100)
    ) {
      errors.push('ingredients must be an array of up to 40 non-empty strings.');
    }
  }

  return errors;
}

async function createFoodItem(req, res, next) {
  try {
    const errors = validateFoodItemFields(req.body, { isCreate: true });
    if (errors.length > 0) {
      return res.status(400).json({ status: 'error', success: false, message: errors.join(' '), errors });
    }

    const cat = await Category.findById(Number(req.body.category_id));
    if (!cat) {
      return res.status(404).json({ status: 'error', success: false, message: 'Referenced food category does not exist.' });
    }

    const created = await FoodItem.create(req.body);
    return res.status(201).json({
      status: 'success',
      success: true,
      message: 'Food item created successfully.',
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

async function updateFoodItem(req, res, next) {
  try {
    const itemId = normalizeFoodId(req.params.id, 'food item ID');
    const errors = validateFoodItemFields(req.body, { isCreate: false });
    if (errors.length > 0) {
      return res.status(400).json({ status: 'error', success: false, message: errors.join(' '), errors });
    }
    if (Object.keys(req.body).length === 0) {
      return res.status(400).json({ status: 'error', success: false, message: 'Provide at least one field to update.' });
    }

    if (req.body.category_id !== undefined) {
      const cat = await Category.findById(Number(req.body.category_id));
      if (!cat) {
        return res.status(404).json({ status: 'error', success: false, message: 'Referenced food category does not exist.' });
      }
    }

    const updated = await FoodItem.update(itemId, req.body);
    if (!updated) {
      return res.status(404).json({ status: 'error', success: false, message: `Food item ${itemId} not found.` });
    }

    return res.status(200).json({
      status: 'success',
      success: true,
      message: 'Food item updated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

async function updateFoodItemAvailability(req, res, next) {
  try {
    const itemId = normalizeFoodId(req.params.id, 'food item ID');
    if (!isPlainObject(req.body) || typeof req.body.is_available !== 'boolean') {
      return res.status(400).json({ status: 'error', success: false, message: 'is_available boolean is required.' });
    }

    const updated = await FoodItem.updateAvailability(itemId, req.body.is_available);
    if (!updated) {
      return res.status(404).json({ status: 'error', success: false, message: `Food item ${itemId} not found.` });
    }

    return res.status(200).json({
      status: 'success',
      success: true,
      message: `Food item marked as ${updated.is_available ? 'available' : 'unavailable'}.`,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

async function updateFoodItemSpecial(req, res, next) {
  try {
    const itemId = normalizeFoodId(req.params.id, 'food item ID');
    const errors = validateFoodItemFields(
      {
        is_special: req.body?.is_special,
        special_badge: req.body?.special_badge,
        special_start_at: req.body?.special_start_at,
        special_end_at: req.body?.special_end_at,
      },
      { isCreate: false }
    );
    if (typeof req.body?.is_special !== 'boolean') {
      errors.unshift('is_special boolean is required.');
    }
    if (errors.length > 0) {
      return res.status(400).json({ status: 'error', success: false, message: errors.join(' '), errors });
    }

    const updated = await FoodItem.update(itemId, {
      is_special: req.body.is_special,
      special_badge: req.body.is_special ? req.body.special_badge ?? null : null,
      special_start_at: req.body.is_special ? req.body.special_start_at ?? null : null,
      special_end_at: req.body.is_special ? req.body.special_end_at ?? null : null,
    });

    if (!updated) {
      return res.status(404).json({ status: 'error', success: false, message: `Food item ${itemId} not found.` });
    }

    return res.status(200).json({
      status: 'success',
      success: true,
      message: 'Daily special configuration updated.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

// =============================================================================
// 3. AUTHORIZED DELIVERY ROOMS FOR AUTHENTICATED CALLER
// =============================================================================

/**
 * GET /api/food/my-delivery-rooms
 * Returns rooms eligible for in-room dining delivery for the authenticated user:
 * - Guest: rooms where they hold an active confirmed or checked_in stay today.
 * - Staff/Admin: all currently active resort rooms.
 */
async function getMyDeliveryRooms(req, res, next) {
  try {
    const resortToday = getResortTodayIso();

    if (isPrivilegedCaller(req)) {
      const { rows } = await db.query(
        "SELECT id AS room_id, room_number, name AS room_name, type AS room_type, status FROM rooms WHERE status = 'active' ORDER BY room_number ASC"
      );
      const data = rows.map((r) => {
        const displayNum = /^room\s+/i.test(String(r.room_number)) ? r.room_number : `Room ${r.room_number}`;
        return {
          room_id: r.room_id,
          room_number: displayNum,
          room_name: `${r.room_name} — ${displayNum}`,
          room_type: r.room_type,
        };
      });
      return res.status(200).json({ status: 'success', success: true, count: data.length, data });
    }

    const { rows } = await db.query(
      `SELECT b.id AS booking_id, b.reference AS booking_reference, b.status AS booking_status,
              b.check_in, b.check_out,
              r.id AS room_id, r.room_number, r.name AS room_name, r.type AS room_type
       FROM bookings b
       JOIN rooms r ON r.id = b.room_id
       WHERE b.user_id = $1
         AND r.status = 'active'
         AND b.status IN ('confirmed', 'checked_in')
         AND b.check_in <= $2::date
         AND b.check_out >= $2::date
       ORDER BY CASE WHEN b.status = 'checked_in' THEN 0 ELSE 1 END, b.check_in ASC`,
      [req.user.id, resortToday]
    );

    const data = rows.map((r) => {
      const displayNum = /^room\s+/i.test(String(r.room_number)) ? r.room_number : `Room ${r.room_number}`;
      return {
        room_id: r.room_id,
        booking_id: r.booking_id,
        booking_reference: r.booking_reference,
        booking_status: r.booking_status,
        check_in: r.check_in,
        check_out: r.check_out,
        room_number: displayNum,
        room_name: `${r.room_name} — ${displayNum}`,
        room_type: r.room_type,
      };
    });

    return res.status(200).json({
      status: 'success',
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    next(error);
  }
}

// =============================================================================
// 4. AUTHORIZED TRANSACTIONAL ORDER CREATION & MANAGEMENT
// =============================================================================

/**
 * POST /api/food/orders
 * Requires authenticated user. Verifies active room & booking ownership inside DB transaction.
 * Accepts room_id (preferred) or room_number; NEVER trusts client prices, room names, or customer_id.
 */
async function createOrder(req, res, next) {
  try {
    if (!req.user || (!req.user.id && !req.user.user_id)) {
      return res.status(401).json({
        status: 'error',
        success: false,
        message: 'Authentication required to place an in-room dining order.',
      });
    }

    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        status: 'error',
        success: false,
        message: 'Request body must be a JSON object.',
      });
    }

    const { room_id, room_number, special_note, items } = req.body;

    // 1. Validate room identifier (room_id OR room_number required)
    let parsedRoomId = null;
    let parsedRoomNumber = null;

    if (room_id !== undefined && room_id !== null && room_id !== '') {
      if (!isStrictPositiveInt(room_id)) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: 'room_id must be a valid positive integer.',
        });
      }
      parsedRoomId = Number(room_id);
    } else if (room_number !== undefined && room_number !== null && typeof room_number === 'string' && room_number.trim() !== '') {
      if (room_number.trim().length > 50) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: 'room_number exceeds maximum length of 50 characters.',
        });
      }
      parsedRoomNumber = room_number.trim();
    } else {
      return res.status(400).json({
        status: 'error',
        success: false,
        message: 'Either room_id or room_number is required for in-room dining delivery.',
      });
    }

    // 2. Validate special_note
    let validatedSpecialNote = null;
    if (special_note !== undefined && special_note !== null) {
      if (typeof special_note !== 'string') {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: 'special_note must be a string.',
        });
      }
      const trimmedNote = special_note.trim();
      if (trimmedNote.length > 500) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: 'special_note exceeds maximum allowed length of 500 characters.',
        });
      }
      validatedSpecialNote = trimmedNote.length > 0 ? trimmedNote : null;
    }

    // 3. Validate items array (1..50 entries, each qty 1..50, combined qty <= 50)
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        status: 'error',
        success: false,
        message: 'Cart must contain at least one item.',
      });
    }
    if (items.length > MAX_ORDER_ITEMS_ARRAY) {
      return res.status(400).json({
        status: 'error',
        success: false,
        message: `Cart cannot exceed ${MAX_ORDER_ITEMS_ARRAY} line items per order.`,
      });
    }

    const itemMap = new Map();
    for (let i = 0; i < items.length; i++) {
      const raw = items[i];
      if (!isPlainObject(raw)) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: `Invalid item format at index ${i}. Item must be an object with item_id and quantity.`,
        });
      }

      const rawId = raw.item_id !== undefined ? raw.item_id : raw.id;
      if (!isStrictPositiveInt(rawId)) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: `Invalid item_id at index ${i}. Item ID must be a positive integer.`,
        });
      }
      const parsedId = Number(rawId);

      const rawQty = raw.quantity !== undefined ? raw.quantity : raw.qty;
      if (!isStrictPositiveInt(rawQty, { max: 50 })) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: `Invalid quantity for item ${parsedId}. Quantity must be an integer between 1 and 50.`,
        });
      }
      const parsedQty = Number(rawQty);

      const combinedQty = (itemMap.get(parsedId) || 0) + parsedQty;
      if (combinedQty > 50) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: `Combined quantity for item ${parsedId} (${combinedQty}) exceeds maximum allowed quantity of 50.`,
        });
      }
      itemMap.set(parsedId, combinedQty);
    }

    const actorUserId = req.user.id !== undefined && req.user.id !== null ? req.user.id : req.user.user_id;
    const actorRole = String(req.user.role || 'guest').toLowerCase();

    const createdOrder = await Order.createAuthorizedOrder({
      actorUserId,
      actorRole,
      requestedRoomId: parsedRoomId,
      requestedRoomNumber: parsedRoomNumber,
      specialNote: validatedSpecialNote,
      itemMap,
    });

    const responseData = isPrivilegedCaller(req)
      ? createdOrder
      : Order.sanitizeOrderForGuest(createdOrder);

    return res.status(201).json({
      status: 'success',
      success: true,
      message: 'In-room dining order placed successfully.',
      data: responseData,
    });
  } catch (error) {
    next(error);
  }
}

async function getOrderById(req, res, next) {
  try {
    if (!req.user || (!req.user.id && !req.user.user_id)) {
      return res.status(401).json({
        status: 'error',
        success: false,
        message: 'Authentication required.',
      });
    }

    const parsedId = normalizeFoodId(req.params?.id, 'order ID');
    const order = await Order.findById(parsedId);

    if (!order) {
      return res.status(404).json({
        status: 'error',
        success: false,
        message: `Order with ID ${parsedId} not found.`,
      });
    }

    const userRole = (req.user.role || '').toLowerCase();
    const userId = String(req.user.id || req.user.user_id);

    if (userRole === 'admin' || userRole === 'staff') {
      return res.status(200).json({
        status: 'success',
        success: true,
        data: order,
      });
    }

    if (userRole === 'guest') {
      if (!order.customer_id || String(order.customer_id) !== userId) {
        return res.status(403).json({
          status: 'error',
          success: false,
          message: 'Access denied. You do not have permission to view this order.',
        });
      }

      return res.status(200).json({
        status: 'success',
        success: true,
        data: Order.sanitizeOrderForGuest(order),
      });
    }

    return res.status(403).json({
      status: 'error',
      success: false,
      message: 'Access denied. You do not have permission to view this order.',
    });
  } catch (error) {
    next(error);
  }
}

async function getOrderTrackingByCode(req, res, next) {
  try {
    const rawCode = req.params.order_code;
    const normalizedCode = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';

    if (!normalizedCode || !Order.ORDER_CODE_REGEX.test(normalizedCode)) {
      return res.status(400).json({
        status: 'error',
        success: false,
        message: 'Invalid order code format. Expected format: ORD-YYYYMMDD-XXXXXXXX.',
      });
    }

    const tracking = await Order.findTrackingByCode(normalizedCode);

    if (!tracking) {
      return res.status(404).json({
        status: 'error',
        success: false,
        message: `Order with code "${normalizedCode}" not found.`,
      });
    }

    return res.status(200).json({
      status: 'success',
      success: true,
      data: tracking,
    });
  } catch (error) {
    next(error);
  }
}

async function getBatchOrderTracking(req, res, next) {
  try {
    const { order_codes } = req.body || {};

    if (!order_codes || !Array.isArray(order_codes)) {
      return res.status(400).json({
        status: 'error',
        success: false,
        message: 'order_codes is required and must be an array of order codes.',
      });
    }

    if (order_codes.length === 0 || order_codes.length > 10) {
      return res.status(400).json({
        status: 'error',
        success: false,
        message: 'order_codes array must contain between 1 and 10 order codes.',
      });
    }

    const normalizedCodes = [];
    for (let i = 0; i < order_codes.length; i++) {
      const code = order_codes[i];
      if (typeof code !== 'string') {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: `Invalid order code at index ${i}. Each order code must be a string.`,
        });
      }
      const trimmedCode = code.trim().toUpperCase();
      if (!Order.ORDER_CODE_REGEX.test(trimmedCode)) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: `Invalid order code format at index ${i}: "${code}". Expected format: ORD-YYYYMMDD-XXXXXXXX.`,
        });
      }
      normalizedCodes.push(trimmedCode);
    }

    const uniqueCodes = Array.from(new Set(normalizedCodes));
    const trackingList = await Order.findBatchTrackingByCodes(uniqueCodes);

    return res.status(200).json({
      status: 'success',
      success: true,
      count: trackingList.length,
      data: trackingList,
    });
  } catch (error) {
    next(error);
  }
}

async function updateOrderStatus(req, res, next) {
  try {
    const authenticatedUserId =
      req.user?.id !== undefined && req.user?.id !== null ? req.user.id : req.user?.user_id;

    if (!req.user || authenticatedUserId === undefined || authenticatedUserId === null) {
      return res.status(401).json({
        status: 'error',
        success: false,
        message: 'Authentication required.',
      });
    }

    const userRole = String(req.user.role || '').trim().toLowerCase();
    if (!['staff', 'admin'].includes(userRole)) {
      return res.status(403).json({
        status: 'error',
        success: false,
        message: 'Access denied. Only authorized resort staff or administrators may update order status.',
      });
    }

    const rawCode = req.params?.order_code;
    const normalizedCode = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    if (!normalizedCode || !Order.ORDER_CODE_REGEX.test(normalizedCode)) {
      return res.status(400).json({
        status: 'error',
        success: false,
        message: 'Invalid order code format. Expected format: ORD-YYYYMMDD-XXXXXXXX.',
      });
    }

    const { status: rawStatus, change_reason, reason } = req.body || {};
    const targetStatus = typeof rawStatus === 'string' ? rawStatus.trim() : '';

    if (!targetStatus) {
      return res.status(400).json({
        status: 'error',
        success: false,
        message: `status is required. Allowed target statuses: ${ALLOWED_STAFF_TARGET_STATUSES.join(', ')}.`,
      });
    }

    if (!ALLOWED_STAFF_TARGET_STATUSES.includes(targetStatus)) {
      return res.status(400).json({
        status: 'error',
        success: false,
        message: `Invalid target status "${targetStatus}". Allowed target statuses: ${ALLOWED_STAFF_TARGET_STATUSES.join(', ')}.`,
      });
    }

    const rawReason = change_reason !== undefined ? change_reason : reason;
    let validatedReason = null;
    if (rawReason !== undefined && rawReason !== null) {
      if (typeof rawReason !== 'string') {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: 'change_reason must be a string.',
        });
      }
      const trimmedReason = rawReason.trim();
      if (trimmedReason.length > 255) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: 'change_reason exceeds maximum allowed length of 255 characters.',
        });
      }
      validatedReason = trimmedReason.length > 0 ? trimmedReason : null;
    }

    const result = await Order.transitionStatus({
      orderCode: normalizedCode,
      nextStatus: targetStatus,
      changeReason: validatedReason,
      changedByUserId: authenticatedUserId,
    });

    return res.status(200).json({
      status: 'success',
      success: true,
      message: `Order ${result.order_code} status transitioned from "${result.previous_status}" to "${result.status}".`,
      data: result,
    });
  } catch (error) {
    if (error.code === 'ORDER_NOT_FOUND') {
      return res.status(404).json({ status: 'error', success: false, message: error.message });
    }
    if (error.code === 'TERMINAL_STATE') {
      return res.status(409).json({ status: 'error', success: false, message: error.message });
    }
    if (error.code === 'INVALID_TRANSITION') {
      return res.status(422).json({ status: 'error', success: false, message: error.message });
    }
    if (error.code === 'REASON_REQUIRED' || error.code === 'INVALID_STATUS') {
      return res.status(400).json({ status: 'error', success: false, message: error.message });
    }
    next(error);
  }
}

async function getMyOrders(req, res, next) {
  try {
    const authenticatedUserId =
      req.user?.id !== undefined && req.user?.id !== null ? req.user.id : req.user?.user_id;

    if (!req.user || authenticatedUserId === undefined || authenticatedUserId === null) {
      return res.status(401).json({
        status: 'error',
        success: false,
        message: 'Authentication required to view your order history.',
      });
    }

    const rawStatus = extractQueryString(req.query.status, 'status', { maxLength: 30 });
    let validatedStatus;
    if (rawStatus !== undefined) {
      if (!Order.ALL_STATUSES.includes(rawStatus)) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: `Invalid status filter "${rawStatus}". Allowed values: ${Order.ALL_STATUSES.join(', ')}.`,
        });
      }
      validatedStatus = rawStatus;
    }

    const rawPage = req.query.page !== undefined ? parseInt(req.query.page, 10) : 1;
    const rawLimit = req.query.limit !== undefined ? parseInt(req.query.limit, 10) : 10;
    const safePage = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    const safeLimit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(50, rawLimit) : 10;

    const result = await Order.findByCustomerId(authenticatedUserId, {
      page: safePage,
      limit: safeLimit,
      status: validatedStatus,
    });

    return res.status(200).json({
      status: 'success',
      success: true,
      count: result.orders.length,
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
      data: result.orders,
    });
  } catch (error) {
    next(error);
  }
}

async function getAllOrders(req, res, next) {
  try {
    const authenticatedUserId =
      req.user?.id !== undefined && req.user?.id !== null ? req.user.id : req.user?.user_id;

    if (!req.user || authenticatedUserId === undefined || authenticatedUserId === null) {
      return res.status(401).json({ status: 'error', success: false, message: 'Authentication required.' });
    }

    const userRole = String(req.user.role || '').trim().toLowerCase();
    if (!['staff', 'admin'].includes(userRole)) {
      return res.status(403).json({
        status: 'error',
        success: false,
        message: 'Access denied. Only authorized resort staff or administrators may view all orders.',
      });
    }

    const filters = {};

    const rawStatus = extractQueryString(req.query.status, 'status', { maxLength: 30 });
    if (rawStatus !== undefined) {
      if (!Order.ALL_STATUSES.includes(rawStatus)) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: `Invalid status filter "${rawStatus}". Allowed values: ${Order.ALL_STATUSES.join(', ')}.`,
        });
      }
      filters.status = rawStatus;
    }

    const rawRoom = extractQueryString(req.query.room, 'room', { maxLength: 80 });
    if (rawRoom !== undefined) filters.room = rawRoom;

    const rawDate = extractQueryString(req.query.date, 'date', { maxLength: 20 });
    if (rawDate !== undefined) {
      if (!isValidDateString(rawDate)) {
        return res.status(400).json({
          status: 'error',
          success: false,
          message: 'Invalid date filter format. Expected valid calendar date YYYY-MM-DD.',
        });
      }
      filters.date = rawDate;
    }

    const rawSearch = extractQueryString(req.query.search, 'search', { maxLength: 100 });
    if (rawSearch !== undefined) filters.search = rawSearch;

    const rawPage = req.query.page !== undefined ? parseInt(req.query.page, 10) : 1;
    const rawLimit = req.query.limit !== undefined ? parseInt(req.query.limit, 10) : 20;
    const safePage = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    const safeLimit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 20;

    const result = await Order.findAll(filters, { page: safePage, limit: safeLimit });

    return res.status(200).json({
      status: 'success',
      success: true,
      count: result.orders.length,
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
      data: result.orders,
    });
  } catch (error) {
    next(error);
  }
}

async function getOrderStats(_req, res, next) {
  try {
    const stats = await Order.getStats();
    return res.status(200).json({
      status: 'success',
      success: true,
      data: stats,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getCategories,
  createCategory,
  updateCategory,
  updateCategoryStatus,
  getFoodItems,
  getFoodItemById,
  getDailySpecials,
  createFoodItem,
  updateFoodItem,
  updateFoodItemAvailability,
  updateFoodItemSpecial,
  getMyDeliveryRooms,
  createOrder,
  getOrderById,
  getOrderTrackingByCode,
  getBatchOrderTracking,
  updateOrderStatus,
  getMyOrders,
  getAllOrders,
  getOrderStats,
};
