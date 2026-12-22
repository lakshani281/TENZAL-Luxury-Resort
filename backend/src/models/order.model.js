const crypto = require('crypto');
const db = require('../../config/db');
const { getResortTodayIso } = require('../../config/envConfig');
const { escapeLikePattern } = require('../../validators/commonValidator');
const { AppError } = require('../../middleware/errorHandler');

/**
 * Valid state machine transitions for in-room dining orders.
 * Terminal states: 'Delivered', 'Cancelled' (no transitions out).
 */
const VALID_STATUS_TRANSITIONS = Object.freeze({
  Pending: Object.freeze(['In Kitchen', 'Cancelled']),
  'In Kitchen': Object.freeze(['Out for Delivery', 'Cancelled']),
  'Out for Delivery': Object.freeze(['Delivered']),
  Delivered: Object.freeze([]),
  Cancelled: Object.freeze([]),
});

const ALL_STATUSES = Object.freeze(['Pending', 'In Kitchen', 'Out for Delivery', 'Delivered', 'Cancelled']);

// Supports both legacy 6-hex codes and hardened 8-hex codes
const ORDER_CODE_REGEX = /^ORD-\d{8}-[A-F0-9]{6,8}$/;

function parseNullablePositiveInt(value) {
  if (value === undefined || value === null) return null;
  const str = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^[1-9]\d*$/.test(str)) return null;
  const parsed = Number(str);
  return Number.isSafeInteger(parsed) && parsed <= 2147483647 ? parsed : null;
}

function formatOrder(orderRow, detailRows = [], historyRows = []) {
  if (!orderRow) return null;

  return {
    order_id: orderRow.order_id,
    order_code: orderRow.order_code,
    room_id: orderRow.room_id !== undefined ? orderRow.room_id : null,
    booking_id: orderRow.booking_id !== undefined ? orderRow.booking_id : null,
    room_number: orderRow.room_number,
    room_name: orderRow.room_name,
    customer_id: orderRow.customer_id !== undefined ? orderRow.customer_id : null,
    special_note: orderRow.special_note,
    subtotal: parseFloat(orderRow.subtotal),
    service_charge: parseFloat(orderRow.service_charge),
    total_amount: parseFloat(orderRow.total_amount),
    status: orderRow.status,
    estimated_delivery_minutes: orderRow.estimated_delivery_minutes,
    created_at: orderRow.created_at,
    updated_at: orderRow.updated_at,
    items: detailRows.map((d) => ({
      order_detail_id: d.order_detail_id,
      order_id: d.order_id,
      item_id: d.item_id,
      item_name: d.item_name,
      unit_price: parseFloat(d.unit_price),
      quantity: d.quantity,
      line_total: parseFloat(d.line_total),
      created_at: d.created_at,
    })),
    status_history: historyRows.map((h) => ({
      history_id: h.history_id,
      order_id: h.order_id,
      previous_status: h.previous_status,
      new_status: h.new_status,
      changed_by_user_id: h.changed_by_user_id,
      change_reason: h.change_reason,
      created_at: h.created_at,
    })),
  };
}

/**
 * Strip internal staff-only audit fields (staff user IDs and internal change reasons)
 * from guest-facing order detail responses.
 */
function sanitizeOrderForGuest(order) {
  if (!order) return null;
  return {
    ...order,
    status_history: (order.status_history || []).map((h) => ({
      history_id: h.history_id,
      previous_status: h.previous_status,
      new_status: h.new_status,
      created_at: h.created_at,
    })),
  };
}

/**
 * Generate a unique, human-friendly order code with 32 bits of random entropy (8 hex chars)
 * using the resort's local calendar date (Asia/Colombo).
 * Example: ORD-20261222-7F3A2B9C (21 chars, fits VARCHAR(30))
 */
function generateOrderCode() {
  const dateCompact = getResortTodayIso().replace(/-/g, '');
  const randomSuffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `ORD-${dateCompact}-${randomSuffix}`;
}

function buildCanonicalRoomFields(room) {
  const rawNum = String(room.room_number || '').trim();
  const formattedRoomNumber = /^room\s+/i.test(rawNum) ? rawNum : `Room ${rawNum}`;
  const formattedRoomName = room.name.toLowerCase().includes(formattedRoomNumber.toLowerCase())
    ? room.name
    : `${room.name} — ${formattedRoomNumber}`;
  return { roomNumber: formattedRoomNumber, roomName: formattedRoomName };
}

class OrderModel {
  static generateCode() {
    return generateOrderCode();
  }

  static get ALL_STATUSES() {
    return ALL_STATUSES;
  }

  static get VALID_STATUS_TRANSITIONS() {
    return VALID_STATUS_TRANSITIONS;
  }

  static get ORDER_CODE_REGEX() {
    return ORDER_CODE_REGEX;
  }

  static sanitizeOrderForGuest(order) {
    return sanitizeOrderForGuest(order);
  }

  /**
   * Fully transactional, TOCTOU-free, authorization-enforced in-room dining order creation.
   *
   * Executes inside a single PostgreSQL transaction:
   * 1. Resolves room authoritatively from `rooms` (by room_id or room_number; NEVER hardcoded).
   * 2. Verifies room is `active`.
   * 3. For guest callers: verifies active `confirmed`/`checked_in` booking owned by `actorUserId`
   *    for that room covering the resort's current date (`check_in <= today <= check_out`).
   *    For admin/staff callers: explicit operational permission; optionally binds active booking.
   * 4. Re-fetches and validates ALL requested `food_items` + `food_categories` (`FOR SHARE`),
   *    verifying category active, item available, and daily special windows using PostgreSQL CURRENT_TIMESTAMP.
   * 5. Calculates integer-cent totals authoritatively on the server and inserts `orders`,
   *    immutable `order_details` snapshots, and initial `order_status_history`.
   */
  static async createAuthorizedOrder({
    actorUserId,
    actorRole,
    requestedRoomId = null,
    requestedRoomNumber = null,
    specialNote = null,
    itemMap,
  }) {
    const maxRetries = 3;
    const isStaffOrAdmin = ['admin', 'staff'].includes(String(actorRole || '').toLowerCase());
    const resortToday = getResortTodayIso();
    const itemIds = Array.from(itemMap.keys());
    let currentOrderCode = generateOrderCode();

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const client = await db.pool.connect();

      try {
        await client.query('BEGIN');

        // 1. Resolve room authoritatively from rooms table (FOR SHARE)
        let roomRes;
        if (requestedRoomId !== null && requestedRoomId !== undefined) {
          roomRes = await client.query(
            'SELECT id, room_number, name, status FROM rooms WHERE id = $1 FOR SHARE',
            [requestedRoomId]
          );
        } else {
          const trimmedRoomNumber = String(requestedRoomNumber || '').trim();
          const strippedRoomNumber = trimmedRoomNumber.replace(/^room\s+/i, '').trim();
          roomRes = await client.query(
            `SELECT id, room_number, name, status
             FROM rooms
             WHERE LOWER(TRIM(room_number)) = LOWER($1)
                OR LOWER(TRIM(room_number)) = LOWER($2)
             LIMIT 1
             FOR SHARE`,
            [trimmedRoomNumber, strippedRoomNumber]
          );
        }

        if (!roomRes.rows || roomRes.rows.length === 0) {
          throw new AppError('Requested delivery room was not found in resort records.', 404);
        }

        const room = roomRes.rows[0];
        if (room.status !== 'active') {
          throw new AppError(
            `In-room dining delivery is unavailable because room "${room.room_number}" is currently '${room.status}'.`,
            422
          );
        }

        // 2. Verify active booking authorization inside the transaction
        let resolvedBookingId = null;
        let resolvedCustomerId = parseNullablePositiveInt(actorUserId);

        if (!isStaffOrAdmin) {
          if (resolvedCustomerId === null) {
            throw new AppError('Authentication required to place in-room dining orders.', 401);
          }

          const bookingRes = await client.query(
            `SELECT id, reference, room_id, user_id, status, check_in, check_out
             FROM bookings
             WHERE room_id = $1
               AND user_id = $2
               AND status IN ('confirmed', 'checked_in')
               AND check_in <= $3::date
               AND check_out >= $3::date
             ORDER BY CASE WHEN status = 'checked_in' THEN 0 ELSE 1 END, id DESC
             LIMIT 1
             FOR SHARE`,
            [room.id, resolvedCustomerId, resortToday]
          );

          if (!bookingRes.rows || bookingRes.rows.length === 0) {
            throw new AppError(
              'In-room dining delivery requires an active confirmed or checked-in reservation for this room on today\'s date.',
              403,
              'ROOM_DELIVERY_UNAUTHORIZED'
            );
          }

          resolvedBookingId = bookingRes.rows[0].id;
        } else {
          // Staff/Admin: optionally link any active checked-in/confirmed booking in that room
          const activeRoomBookingRes = await client.query(
            `SELECT id, user_id
             FROM bookings
             WHERE room_id = $1
               AND status IN ('checked_in', 'confirmed')
               AND check_in <= $2::date
               AND check_out >= $2::date
             ORDER BY CASE WHEN status = 'checked_in' THEN 0 ELSE 1 END, id DESC
             LIMIT 1`,
            [room.id, resortToday]
          );
          if (activeRoomBookingRes.rows && activeRoomBookingRes.rows.length > 0) {
            resolvedBookingId = activeRoomBookingRes.rows[0].id;
            if (activeRoomBookingRes.rows[0].user_id) {
              resolvedCustomerId = activeRoomBookingRes.rows[0].user_id;
            }
          }
        }

        // 3. Re-fetch & lock food items + categories inside transaction using DB CURRENT_TIMESTAMP
        const { rows: dbItems } = await client.query(
          `SELECT
             fi.item_id,
             fi.name,
             fi.price,
             fi.prep_time_minutes,
             fi.is_available,
             fi.is_special,
             fi.special_start_at,
             fi.special_end_at,
             fc.is_active AS category_is_active,
             (fi.is_special AND fi.special_start_at IS NOT NULL AND fi.special_start_at > CURRENT_TIMESTAMP) AS special_not_started,
             (fi.is_special AND fi.special_end_at IS NOT NULL AND fi.special_end_at < CURRENT_TIMESTAMP) AS special_ended
           FROM food_items fi
           JOIN food_categories fc ON fi.category_id = fc.category_id
           WHERE fi.item_id = ANY($1::int[])
           FOR SHARE OF fi, fc`,
          [itemIds]
        );

        const dbItemMap = new Map(dbItems.map((it) => [it.item_id, it]));

        for (const itemId of itemIds) {
          const dbItem = dbItemMap.get(itemId);
          if (!dbItem || !dbItem.category_is_active) {
            throw new AppError(
              `Food item with ID ${itemId} does not exist or belongs to an inactive category.`,
              422,
              'ITEM_UNAVAILABLE'
            );
          }
          if (!dbItem.is_available) {
            throw new AppError(
              `Food item "${dbItem.name}" is currently sold out and cannot be ordered.`,
              422,
              'ITEM_UNAVAILABLE'
            );
          }
          if (dbItem.special_not_started) {
            throw new AppError(`Daily special "${dbItem.name}" is not yet active.`, 422, 'SPECIAL_INACTIVE');
          }
          if (dbItem.special_ended) {
            throw new AppError(`Daily special "${dbItem.name}" is no longer active.`, 422, 'SPECIAL_INACTIVE');
          }
        }

        // 4. Server-authoritative integer-cent pricing
        let subtotalCents = 0;
        const prepTimes = [];
        const orderItems = [];

        for (const [itemId, quantity] of itemMap.entries()) {
          const dbItem = dbItemMap.get(itemId);
          const unitPriceCents = Math.round(parseFloat(dbItem.price) * 100);
          const lineTotalCents = unitPriceCents * quantity;
          subtotalCents += lineTotalCents;
          prepTimes.push(dbItem.prep_time_minutes || 20);

          orderItems.push({
            item_id: dbItem.item_id,
            item_name: dbItem.name,
            unit_price: (unitPriceCents / 100).toFixed(2),
            quantity,
            line_total: (lineTotalCents / 100).toFixed(2),
          });
        }

        const serviceChargeCents = Math.round(subtotalCents * 0.1);
        const grandTotalCents = subtotalCents + serviceChargeCents;

        const subtotal = (subtotalCents / 100).toFixed(2);
        const serviceCharge = (serviceChargeCents / 100).toFixed(2);
        const totalAmount = (grandTotalCents / 100).toFixed(2);

        const maxPrepTime = prepTimes.length > 0 ? Math.max(...prepTimes) : 20;
        const estimatedDeliveryMinutes = Math.max(30, maxPrepTime + 10);
        const { roomNumber, roomName } = buildCanonicalRoomFields(room);

        // 5. Insert orders, order_details snapshots, and initial status history
        const { rows: orderRows } = await client.query(
          `INSERT INTO orders (
             order_code,
             room_id,
             booking_id,
             room_number,
             room_name,
             customer_id,
             special_note,
             subtotal,
             service_charge,
             total_amount,
             status,
             estimated_delivery_minutes
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Pending', $11)
           RETURNING *;`,
          [
            currentOrderCode,
            room.id,
            resolvedBookingId,
            roomNumber,
            roomName,
            resolvedCustomerId,
            specialNote,
            subtotal,
            serviceCharge,
            totalAmount,
            estimatedDeliveryMinutes,
          ]
        );

        const createdOrder = orderRows[0];
        const orderId = createdOrder.order_id;
        const insertedDetails = [];

        for (const item of orderItems) {
          const { rows: detailRows } = await client.query(
            `INSERT INTO order_details (order_id, item_id, item_name, unit_price, quantity, line_total)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *;`,
            [orderId, item.item_id, item.item_name, item.unit_price, item.quantity, item.line_total]
          );
          insertedDetails.push(detailRows[0]);
        }

        const reason = isStaffOrAdmin
          ? 'In-room dining order placed by resort staff'
          : 'Order placed by authenticated guest for verified stay';
        const { rows: historyRows } = await client.query(
          `INSERT INTO order_status_history (
             order_id, previous_status, new_status, changed_by_user_id, change_reason
           ) VALUES ($1, NULL, 'Pending', $2, $3)
           RETURNING *;`,
          [orderId, parseNullablePositiveInt(actorUserId), reason]
        );

        await client.query('COMMIT');
        return formatOrder(createdOrder, insertedDetails, historyRows);
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Ignore rollback errors
        }

        const isOrderCodeCollision =
          error.code === '23505' &&
          (error.constraint === 'orders_order_code_key' ||
            (error.detail && error.detail.includes('order_code')));

        if (isOrderCodeCollision && attempt < maxRetries) {
          currentOrderCode = generateOrderCode();
          continue;
        }

        throw error;
      } finally {
        client.release();
      }
    }
  }

  /**
   * Direct atomic insert helper (retained for compatibility with mocked unit tests).
   */
  static async create({
    orderCode,
    roomId = null,
    bookingId = null,
    roomNumber,
    roomName,
    customerId = null,
    specialNote = null,
    subtotal,
    serviceCharge,
    totalAmount,
    estimatedDeliveryMinutes = 30,
    items,
  }) {
    const maxRetries = 3;
    let currentOrderCode = orderCode || generateOrderCode();
    const normalizedCustomerId = parseNullablePositiveInt(customerId);
    const normalizedRoomId = parseNullablePositiveInt(roomId);
    const normalizedBookingId = parseNullablePositiveInt(bookingId);

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const client = await db.pool.connect();

      try {
        await client.query('BEGIN');

        const { rows: orderRows } = await client.query(
          `INSERT INTO orders (
             order_code, room_id, booking_id, room_number, room_name, customer_id,
             special_note, subtotal, service_charge, total_amount, status, estimated_delivery_minutes
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Pending', $11)
           RETURNING *;`,
          [
            currentOrderCode,
            normalizedRoomId,
            normalizedBookingId,
            roomNumber,
            roomName,
            normalizedCustomerId,
            specialNote,
            subtotal,
            serviceCharge,
            totalAmount,
            estimatedDeliveryMinutes,
          ]
        );
        const createdOrder = orderRows[0];
        const orderId = createdOrder.order_id;

        const insertedDetails = [];
        for (const item of items) {
          const { rows: detailRows } = await client.query(
            `INSERT INTO order_details (order_id, item_id, item_name, unit_price, quantity, line_total)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *;`,
            [orderId, item.item_id, item.item_name, item.unit_price, item.quantity, item.line_total]
          );
          insertedDetails.push(detailRows[0]);
        }

        const { rows: historyRows } = await client.query(
          `INSERT INTO order_status_history (
             order_id, previous_status, new_status, changed_by_user_id, change_reason
           ) VALUES ($1, NULL, 'Pending', $2, 'Order placed via in-room dining API')
           RETURNING *;`,
          [orderId, normalizedCustomerId]
        );

        await client.query('COMMIT');
        return formatOrder(createdOrder, insertedDetails, historyRows);
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Ignore rollback errors
        }

        const isOrderCodeCollision =
          error.code === '23505' &&
          (error.constraint === 'orders_order_code_key' ||
            (error.detail && error.detail.includes('order_code')));

        if (isOrderCodeCollision && attempt < maxRetries) {
          currentOrderCode = generateOrderCode();
          continue;
        }
        throw error;
      } finally {
        client.release();
      }
    }
  }

  static async findById(orderId) {
    const { rows: orderRows } = await db.query('SELECT * FROM orders WHERE order_id = $1;', [orderId]);
    if (orderRows.length === 0) return null;

    const [{ rows: detailRows }, { rows: historyRows }] = await Promise.all([
      db.query('SELECT * FROM order_details WHERE order_id = $1 ORDER BY order_detail_id ASC;', [orderId]),
      db.query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY history_id ASC;', [orderId]),
    ]);

    return formatOrder(orderRows[0], detailRows, historyRows);
  }

  static async findByCode(orderCode) {
    const { rows: orderRows } = await db.query('SELECT * FROM orders WHERE order_code = $1;', [orderCode]);
    if (orderRows.length === 0) return null;

    const orderId = orderRows[0].order_id;
    const [{ rows: detailRows }, { rows: historyRows }] = await Promise.all([
      db.query('SELECT * FROM order_details WHERE order_id = $1 ORDER BY order_detail_id ASC;', [orderId]),
      db.query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY history_id ASC;', [orderId]),
    ]);

    return formatOrder(orderRows[0], detailRows, historyRows);
  }

  /**
   * Public 5-field minimal order tracking projection (strictly PII-free).
   * Counts total dish quantities ordered via SUM(d.quantity).
   */
  static async findTrackingByCode(orderCode) {
    const { rows } = await db.query(
      `SELECT
         o.order_code,
         o.status,
         o.estimated_delivery_minutes,
         o.created_at,
         COALESCE(SUM(d.quantity), 0)::int AS item_count
       FROM orders o
       LEFT JOIN order_details d ON o.order_id = d.order_id
       WHERE o.order_code = $1
       GROUP BY o.order_id, o.order_code, o.status, o.estimated_delivery_minutes, o.created_at;`,
      [orderCode]
    );
    if (rows.length === 0) return null;

    const row = rows[0];
    return {
      order_code: row.order_code,
      status: row.status,
      estimated_delivery_minutes: row.estimated_delivery_minutes,
      created_at: row.created_at,
      item_count: typeof row.item_count === 'number' ? row.item_count : parseInt(row.item_count, 10) || 0,
    };
  }

  static async findBatchTrackingByCodes(orderCodes) {
    if (!Array.isArray(orderCodes) || orderCodes.length === 0) {
      return [];
    }

    const { rows } = await db.query(
      `SELECT
         o.order_code,
         o.status,
         o.estimated_delivery_minutes,
         o.created_at,
         COALESCE(SUM(d.quantity), 0)::int AS item_count
       FROM orders o
       LEFT JOIN order_details d ON o.order_id = d.order_id
       WHERE o.order_code = ANY($1::text[])
       GROUP BY o.order_id, o.order_code, o.status, o.estimated_delivery_minutes, o.created_at
       ORDER BY o.created_at DESC;`,
      [orderCodes]
    );

    return rows.map((row) => ({
      order_code: row.order_code,
      status: row.status,
      estimated_delivery_minutes: row.estimated_delivery_minutes,
      created_at: row.created_at,
      item_count: typeof row.item_count === 'number' ? row.item_count : parseInt(row.item_count, 10) || 0,
    }));
  }

  static async transitionStatus({
    orderId,
    orderCode,
    nextStatus,
    changeReason = null,
    changedByUserId = null,
  }) {
    if (!orderId && !orderCode) {
      const err = new Error('Either orderId or orderCode must be provided to transition status.');
      err.code = 'INVALID_ARGUMENT';
      throw err;
    }

    if (!nextStatus || typeof nextStatus !== 'string' || !ALL_STATUSES.includes(nextStatus.trim())) {
      const err = new Error(`Invalid target status "${nextStatus}". Allowed statuses: ${ALL_STATUSES.join(', ')}.`);
      err.code = 'INVALID_STATUS';
      throw err;
    }

    const targetStatus = nextStatus.trim();
    const client = await db.pool.connect();

    try {
      await client.query('BEGIN');

      const lockSql = orderId
        ? 'SELECT order_id, order_code, status FROM orders WHERE order_id = $1 FOR UPDATE;'
        : 'SELECT order_id, order_code, status FROM orders WHERE order_code = $1 FOR UPDATE;';
      const lockParam = orderId ? [orderId] : [orderCode.trim().toUpperCase()];

      const { rows: lockRows } = await client.query(lockSql, lockParam);

      if (lockRows.length === 0) {
        const err = new Error('Order not found for status transition.');
        err.code = 'ORDER_NOT_FOUND';
        throw err;
      }

      const lockedOrder = lockRows[0];
      const currentStatus = lockedOrder.status;
      const targetOrderId = lockedOrder.order_id;
      const resolvedOrderCode = lockedOrder.order_code;

      if (currentStatus === 'Delivered' || currentStatus === 'Cancelled') {
        const err = new Error(
          `Cannot transition order ${resolvedOrderCode}: "${currentStatus}" is a terminal state and cannot be modified.`
        );
        err.code = 'TERMINAL_STATE';
        err.currentStatus = currentStatus;
        throw err;
      }

      const allowedTransitions = VALID_STATUS_TRANSITIONS[currentStatus] || [];
      if (!allowedTransitions.includes(targetStatus)) {
        const err = new Error(
          `Invalid status transition for order ${resolvedOrderCode}: Cannot transition from "${currentStatus}" to "${targetStatus}". Allowed transitions: ${allowedTransitions.join(', ')}.`
        );
        err.code = 'INVALID_TRANSITION';
        err.currentStatus = currentStatus;
        err.nextStatus = targetStatus;
        throw err;
      }

      const trimmedReason = typeof changeReason === 'string' ? changeReason.trim() : '';
      if (currentStatus === 'In Kitchen' && targetStatus === 'Cancelled') {
        if (!trimmedReason || trimmedReason.length < 5) {
          const err = new Error(
            'A meaningful cancellation reason (minimum 5 characters) is required when cancelling an order that is already In Kitchen.'
          );
          err.code = 'REASON_REQUIRED';
          throw err;
        }
      }

      const validatedReason =
        trimmedReason.length > 0
          ? trimmedReason.slice(0, 255)
          : `Status transitioned from ${currentStatus} to ${targetStatus}`;

      const validatedChangedBy = parseNullablePositiveInt(changedByUserId);

      const { rows: updatedRows } = await client.query(
        'UPDATE orders SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE order_id = $2 RETURNING *;',
        [targetStatus, targetOrderId]
      );
      const updatedOrder = updatedRows[0];

      const { rows: historyRows } = await client.query(
        `INSERT INTO order_status_history (
           order_id, previous_status, new_status, changed_by_user_id, change_reason
         ) VALUES ($1, $2, $3, $4, $5)
         RETURNING *;`,
        [targetOrderId, currentStatus, targetStatus, validatedChangedBy, validatedReason]
      );
      const createdHistory = historyRows[0];

      await client.query('COMMIT');

      return {
        order_id: targetOrderId,
        order_code: resolvedOrderCode,
        previous_status: currentStatus,
        status: targetStatus,
        updated_at: updatedOrder.updated_at,
        history: {
          history_id: createdHistory.history_id,
          previous_status: createdHistory.previous_status,
          new_status: createdHistory.new_status,
          changed_by_user_id: createdHistory.changed_by_user_id,
          change_reason: createdHistory.change_reason,
          created_at: createdHistory.created_at,
        },
      };
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback errors
      }
      throw error;
    } finally {
      client.release();
    }
  }

  static async findByCustomerId(customerId, { page = 1, limit = 10, status } = {}) {
    const normalizedCustomerId = parseNullablePositiveInt(customerId);
    if (normalizedCustomerId === null) {
      return { orders: [], total: 0, page: 1, limit: 10, totalPages: 0 };
    }

    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
    const offset = (safePage - 1) * safeLimit;

    const conditions = ['customer_id = $1'];
    const params = [normalizedCustomerId];

    if (status && typeof status === 'string' && status.trim().length > 0) {
      params.push(status.trim());
      conditions.push(`status = $${params.length}`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const { rows: countRows } = await db.query(
      `SELECT COUNT(*)::int AS total FROM orders ${whereClause};`,
      params
    );
    const total = countRows[0]?.total || 0;
    const totalPages = Math.ceil(total / safeLimit) || 0;

    if (total === 0) {
      return { orders: [], total: 0, page: safePage, limit: safeLimit, totalPages: 0 };
    }

    const { rows: orderRows } = await db.query(
      `SELECT *
       FROM orders
       ${whereClause}
       ORDER BY created_at DESC, order_id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2};`,
      [...params, safeLimit, offset]
    );

    if (orderRows.length === 0) {
      return { orders: [], total, page: safePage, limit: safeLimit, totalPages };
    }

    const orderIds = orderRows.map((o) => o.order_id);
    const { rows: detailRows } = await db.query(
      `SELECT *
       FROM order_details
       WHERE order_id = ANY($1::int[])
       ORDER BY order_id ASC, order_detail_id ASC;`,
      [orderIds]
    );

    const detailsByOrderId = new Map();
    for (const d of detailRows) {
      if (!detailsByOrderId.has(d.order_id)) detailsByOrderId.set(d.order_id, []);
      detailsByOrderId.get(d.order_id).push({
        order_detail_id: d.order_detail_id,
        order_id: d.order_id,
        item_id: d.item_id,
        item_name: d.item_name,
        unit_price: parseFloat(d.unit_price),
        quantity: d.quantity,
        line_total: parseFloat(d.line_total),
        created_at: d.created_at,
      });
    }

    const orders = orderRows.map((row) => ({
      order_id: row.order_id,
      order_code: row.order_code,
      room_id: row.room_id ?? null,
      booking_id: row.booking_id ?? null,
      room_number: row.room_number,
      room_name: row.room_name,
      customer_id: row.customer_id ?? null,
      special_note: row.special_note,
      subtotal: parseFloat(row.subtotal),
      service_charge: parseFloat(row.service_charge),
      total_amount: parseFloat(row.total_amount),
      status: row.status,
      estimated_delivery_minutes: row.estimated_delivery_minutes,
      created_at: row.created_at,
      updated_at: row.updated_at,
      items: detailsByOrderId.get(row.order_id) || [],
    }));

    return { orders, total, page: safePage, limit: safeLimit, totalPages };
  }

  /**
   * Find all resort orders with index-friendly date range filtering, escaped ILIKE search,
   * batch-loaded details & status history, and pagination metadata (Staff & Admin).
   */
  static async findAll(filters = {}, { page = 1, limit = 20 } = {}) {
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (safePage - 1) * safeLimit;

    const conditions = [];
    const params = [];

    if (filters.status && typeof filters.status === 'string' && filters.status.trim().length > 0) {
      params.push(filters.status.trim());
      conditions.push(`status = $${params.length}`);
    }

    if (filters.room && typeof filters.room === 'string' && filters.room.trim().length > 0) {
      const escaped = escapeLikePattern(filters.room.trim());
      params.push(`%${escaped}%`);
      conditions.push(`(room_number ILIKE $${params.length} ESCAPE '\\' OR room_name ILIKE $${params.length} ESCAPE '\\')`);
    }

    if (filters.date && typeof filters.date === 'string' && filters.date.trim().length > 0) {
      const dateStr = filters.date.trim();
      params.push(`${dateStr}T00:00:00+05:30`);
      const startIdx = params.length;
      conditions.push(
        `(created_at >= $${startIdx}::timestamptz AND created_at < ($${startIdx}::timestamptz + INTERVAL '1 day'))`
      );
    }

    if (filters.search && typeof filters.search === 'string' && filters.search.trim().length > 0) {
      const escaped = escapeLikePattern(filters.search.trim());
      params.push(`%${escaped}%`);
      conditions.push(
        `(order_code ILIKE $${params.length} ESCAPE '\\' OR room_name ILIKE $${params.length} ESCAPE '\\' OR room_number ILIKE $${params.length} ESCAPE '\\')`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows: countRows } = await db.query(
      `SELECT COUNT(*)::int AS total FROM orders ${whereClause};`,
      params
    );
    const total = countRows[0]?.total || 0;
    const totalPages = Math.ceil(total / safeLimit) || 0;

    if (total === 0) {
      return { orders: [], total: 0, page: safePage, limit: safeLimit, totalPages: 0 };
    }

    const { rows: orderRows } = await db.query(
      `SELECT *
       FROM orders
       ${whereClause}
       ORDER BY created_at DESC, order_id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2};`,
      [...params, safeLimit, offset]
    );

    if (orderRows.length === 0) {
      return { orders: [], total, page: safePage, limit: safeLimit, totalPages };
    }

    const orderIds = orderRows.map((o) => o.order_id);

    const [{ rows: detailRows }, { rows: historyRows }] = await Promise.all([
      db.query(
        'SELECT * FROM order_details WHERE order_id = ANY($1::int[]) ORDER BY order_id ASC, order_detail_id ASC;',
        [orderIds]
      ),
      db.query(
        'SELECT * FROM order_status_history WHERE order_id = ANY($1::int[]) ORDER BY order_id ASC, history_id ASC;',
        [orderIds]
      ),
    ]);

    const detailsByOrderId = new Map();
    for (const d of detailRows) {
      if (!detailsByOrderId.has(d.order_id)) detailsByOrderId.set(d.order_id, []);
      detailsByOrderId.get(d.order_id).push({
        order_detail_id: d.order_detail_id,
        order_id: d.order_id,
        item_id: d.item_id,
        item_name: d.item_name,
        unit_price: parseFloat(d.unit_price),
        quantity: d.quantity,
        line_total: parseFloat(d.line_total),
        created_at: d.created_at,
      });
    }

    const historyByOrderId = new Map();
    for (const h of historyRows) {
      if (!historyByOrderId.has(h.order_id)) historyByOrderId.set(h.order_id, []);
      historyByOrderId.get(h.order_id).push({
        history_id: h.history_id,
        order_id: h.order_id,
        previous_status: h.previous_status,
        new_status: h.new_status,
        changed_by_user_id: h.changed_by_user_id,
        change_reason: h.change_reason,
        created_at: h.created_at,
      });
    }

    const orders = orderRows.map((row) => ({
      order_id: row.order_id,
      order_code: row.order_code,
      room_id: row.room_id ?? null,
      booking_id: row.booking_id ?? null,
      room_number: row.room_number,
      room_name: row.room_name,
      customer_id: row.customer_id ?? null,
      special_note: row.special_note,
      subtotal: parseFloat(row.subtotal),
      service_charge: parseFloat(row.service_charge),
      total_amount: parseFloat(row.total_amount),
      status: row.status,
      estimated_delivery_minutes: row.estimated_delivery_minutes,
      created_at: row.created_at,
      updated_at: row.updated_at,
      items: detailsByOrderId.get(row.order_id) || [],
      status_history: historyByOrderId.get(row.order_id) || [],
    }));

    return { orders, total, page: safePage, limit: safeLimit, totalPages };
  }

  /**
   * Real full-DB aggregate KPI counts for Web Admin Overview & Food Orders dashboard.
   */
  static async getStats() {
    const resortToday = getResortTodayIso();
    const { rows } = await db.query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status = 'Pending')::int AS pending,
         COUNT(*) FILTER (WHERE status = 'In Kitchen')::int AS in_kitchen,
         COUNT(*) FILTER (WHERE status = 'Out for Delivery')::int AS out_for_delivery,
         COUNT(*) FILTER (WHERE status = 'Delivered')::int AS delivered,
         COUNT(*) FILTER (WHERE status = 'Cancelled')::int AS cancelled,
         COUNT(*) FILTER (WHERE status IN ('Pending', 'In Kitchen', 'Out for Delivery'))::int AS active,
         COALESCE(SUM(total_amount) FILTER (
           WHERE status != 'Cancelled'
             AND created_at >= ($1 || 'T00:00:00+05:30')::timestamptz
             AND created_at < (($1 || 'T00:00:00+05:30')::timestamptz + INTERVAL '1 day')
         ), 0)::numeric(12,2) AS today_revenue_lkr
       FROM orders;`,
      [resortToday]
    );
    const row = rows[0] || {};
    return {
      total: Number(row.total || 0),
      pending: Number(row.pending || 0),
      in_kitchen: Number(row.in_kitchen || 0),
      out_for_delivery: Number(row.out_for_delivery || 0),
      delivered: Number(row.delivered || 0),
      cancelled: Number(row.cancelled || 0),
      active: Number(row.active || 0),
      today_revenue_lkr: parseFloat(row.today_revenue_lkr || 0),
    };
  }
}

module.exports = OrderModel;
