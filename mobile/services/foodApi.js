/**
 * TENZAL Luxury Resort — In-Room Dining API Service Client
 * File: mobile/services/foodApi.js
 */

import { getBackendOrigin, DEFAULT_TIMEOUT_MS, apiRequest } from './apiConfig';

export { getBackendOrigin, DEFAULT_TIMEOUT_MS };

const ORDER_CODE_REGEX = /^ORD-\d{8}-[A-F0-9]{6,8}$/;

export function getBaseUrl() {
  return `${getBackendOrigin()}/api/food`;
}

export function buildUrl(endpoint, params = {}) {
  const base = getBaseUrl().replace(/\/+$/, '');
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${base}${cleanEndpoint}`;

  const queryParts = [];
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value).trim())}`);
    }
  }

  return queryParts.length > 0 ? `${url}?${queryParts.join('&')}` : url;
}

function buildFoodPath(endpoint, params = {}) {
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const queryParts = [];
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value).trim())}`);
    }
  }
  return `/api/food${cleanEndpoint}${queryParts.length > 0 ? `?${queryParts.join('&')}` : ''}`;
}

/**
 * Normalizes a backend PostgreSQL food item into the UI model.
 */
export function mapFoodItem(item) {
  if (!item) return null;

  const prepMinutes =
    item.prep_time_minutes !== undefined && item.prep_time_minutes !== null
      ? Number(item.prep_time_minutes)
      : null;

  const prepTimeString = prepMinutes ? `~${prepMinutes} min` : item.prepTime || '~20 min';

  return {
    id: item.item_id !== undefined ? String(item.item_id) : item.id ? String(item.id) : '',
    name: item.name || '',
    subtitle: item.subtitle || '',
    description: item.description || item.subtitle || '',
    category: item.category_name || item.category?.name || item.category || 'General',
    price: typeof item.price === 'number' ? item.price : parseFloat(item.price) || 0,
    prepTime: prepTimeString,
    badge: item.special_badge || item.badge || (item.is_special ? "Chef's Special" : null),
    image: item.image_url || item.image || '',
    isAvailable:
      typeof item.is_available === 'boolean'
        ? item.is_available
        : item.isAvailable !== undefined
        ? Boolean(item.isAvailable)
        : true,
    ingredients: Array.isArray(item.ingredients) ? item.ingredients : [],

    item_id: item.item_id !== undefined ? item.item_id : Number(item.id) || null,
    category_id: item.category_id || null,
    category_slug: item.category_slug || '',
    prep_time_minutes: prepMinutes,
    is_special: Boolean(item.is_special),
    special_badge: item.special_badge || null,
    image_url: item.image_url || item.image || '',
    is_available:
      typeof item.is_available === 'boolean'
        ? item.is_available
        : item.isAvailable !== undefined
        ? Boolean(item.isAvailable)
        : true,
  };
}

export function mapFoodItems(items) {
  if (!Array.isArray(items)) return [];
  return items.map(mapFoodItem).filter(Boolean);
}

export async function getCategories({ all = false } = {}) {
  const json = await apiRequest(buildFoodPath('/categories', all ? { all: 'true' } : {}));
  return Array.isArray(json?.data) ? json.data : [];
}

export async function getDailySpecials(categorySlug) {
  const params = {};
  if (categorySlug && categorySlug !== 'All' && categorySlug !== 'all') {
    params.category_slug = categorySlug;
  }
  const json = await apiRequest(buildFoodPath('/specials', params));
  return mapFoodItems(Array.isArray(json?.data) ? json.data : []);
}

export async function getFoodItems({ categorySlug, available = 'all', search } = {}) {
  const params = { available: available || 'all' };
  if (categorySlug && categorySlug !== 'All' && categorySlug !== 'all') {
    params.category_slug = categorySlug;
  }
  if (search && typeof search === 'string' && search.trim().length > 0) {
    params.search = search.trim();
  }
  const json = await apiRequest(buildFoodPath('/items', params));
  return mapFoodItems(Array.isArray(json?.data) ? json.data : []);
}

export async function getFoodItemById(id) {
  if (!id) throw new Error('Food item ID is required.');
  const json = await apiRequest(buildFoodPath(`/items/${encodeURIComponent(String(id).trim())}`));
  if (!json?.data) throw new Error(`Food item #${id} not found.`);
  return mapFoodItem(json.data);
}

/**
 * Fetch delivery rooms authorized for the authenticated guest's active stay (or all active rooms for staff/admin).
 * Endpoint: GET /api/food/my-delivery-rooms
 */
export async function getMyDeliveryRooms(token) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    const authErr = new Error('Please sign in to view your eligible delivery rooms.');
    authErr.status = 401;
    throw authErr;
  }
  const json = await apiRequest(buildFoodPath('/my-delivery-rooms'), {
    method: 'GET',
    token,
  });
  return Array.isArray(json?.data) ? json.data : [];
}

/**
 * Place an authenticated in-room dining order.
 * Backend authoritatively validates room stay authorization, item availability, and pricing in a DB transaction.
 */
export async function createOrder(orderData, token) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    const authErr = new Error('Please sign in to place an in-room dining order.');
    authErr.status = 401;
    throw authErr;
  }

  if (!orderData || typeof orderData !== 'object') {
    throw new Error('Order data is required to place an order.');
  }

  const { room_id, room_number, room_name, special_note, items } = orderData;

  if (!room_id && (!room_number || !String(room_number).trim())) {
    throw new Error('Please select your authorized guest room before ordering.');
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Your food tray is empty. Add at least one dish before ordering.');
  }

  const sanitizedItems = items.map((line, index) => {
    const rawId =
      line.item_id !== undefined
        ? line.item_id
        : line.item?.item_id !== undefined
        ? line.item.item_id
        : line.item?.id !== undefined
        ? line.item.id
        : line.id;

    const parsedId = Number(rawId);
    if (!rawId || !/^\d+$/.test(String(rawId).trim()) || !Number.isInteger(parsedId) || parsedId <= 0) {
      throw new Error(`Invalid item_id at line ${index + 1}.`);
    }

    const rawQty = line.quantity !== undefined ? line.quantity : line.qty;
    const parsedQty = Number(rawQty);
    if (!Number.isInteger(parsedQty) || parsedQty < 1 || parsedQty > 50) {
      throw new Error(`Quantity for item ${parsedId} must be between 1 and 50.`);
    }

    return { item_id: parsedId, quantity: parsedQty };
  });

  const payload = {
    ...(room_id ? { room_id: Number(room_id) } : {}),
    ...(room_number ? { room_number: String(room_number).trim() } : {}),
    ...(room_name ? { room_name: String(room_name).trim() } : {}),
    items: sanitizedItems,
  };

  if (special_note !== undefined && special_note !== null) {
    const trimmedNote = String(special_note).trim();
    if (trimmedNote.length > 500) {
      throw new Error('Special kitchen instructions must be 500 characters or fewer.');
    }
    if (trimmedNote.length > 0) {
      payload.special_note = trimmedNote;
    }
  }

  const json = await apiRequest(buildFoodPath('/orders'), {
    method: 'POST',
    token,
    body: payload,
  });

  if (!json?.data) {
    throw new Error('Order created, but response details were not returned.');
  }

  return json.data;
}

export async function getMyOrders(token, { page = 1, limit = 15, status } = {}) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    const err = new Error('Authentication token is required to view your order history.');
    err.status = 401;
    throw err;
  }

  const params = {
    page: Math.max(1, parseInt(page, 10) || 1),
    limit: Math.min(50, Math.max(1, parseInt(limit, 10) || 15)),
  };

  if (status && typeof status === 'string' && status.trim().length > 0 && status.toLowerCase() !== 'all') {
    params.status = status.trim();
  }

  return apiRequest(buildFoodPath('/orders/my-orders', params), {
    method: 'GET',
    token,
  });
}

export async function getOrderTrackingByCode(orderCode) {
  if (!orderCode || typeof orderCode !== 'string') {
    throw new Error('Order code is required.');
  }

  const cleanCode = orderCode.trim().toUpperCase();
  if (!ORDER_CODE_REGEX.test(cleanCode)) {
    throw new Error('Invalid order code format.');
  }

  const json = await apiRequest(buildFoodPath(`/orders/code/${encodeURIComponent(cleanCode)}`));
  if (!json?.data) throw new Error('Tracking information was not returned.');
  return json.data;
}

export async function getBatchOrderTracking(orderCodes) {
  if (!Array.isArray(orderCodes) || orderCodes.length === 0) return [];

  const validCodes = orderCodes
    .filter((c) => typeof c === 'string' && c.trim().length > 0)
    .map((c) => c.trim().toUpperCase())
    .filter((c) => ORDER_CODE_REGEX.test(c))
    .slice(0, 10);

  if (validCodes.length === 0) return [];

  const json = await apiRequest(buildFoodPath('/orders/tracking/batch'), {
    method: 'POST',
    body: { order_codes: validCodes },
  });

  return Array.isArray(json?.data) ? json.data : [];
}

export default {
  DEFAULT_TIMEOUT_MS,
  getBackendOrigin,
  getBaseUrl,
  buildUrl,
  mapFoodItem,
  mapFoodItems,
  getCategories,
  getDailySpecials,
  getFoodItems,
  getFoodItemById,
  getMyDeliveryRooms,
  createOrder,
  getMyOrders,
  getOrderTrackingByCode,
  getBatchOrderTracking,
};
