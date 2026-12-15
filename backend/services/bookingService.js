/**
 * Booking Service for TENZAL Luxury Resort
 * Room Booking Module | Student ID: 22CIS0276
 */

const pool = require('../config/db');
const { AppError } = require('../middleware/errorHandler');

/**
 * Allowed booking lifecycle status transitions.
 *
 * Lifecycle rules:
 * - pending   -> confirmed | cancelled
 * - confirmed -> completed | cancelled
 * - cancelled -> pending | confirmed (reactivation strictly requires transactional room lock & availability re-check)
 * - completed -> terminal state (no further status changes permitted)
 */
const VALID_BOOKING_TRANSITIONS = Object.freeze({
  pending: Object.freeze(['confirmed', 'cancelled']),
  confirmed: Object.freeze(['completed', 'cancelled']),
  cancelled: Object.freeze(['pending', 'confirmed']),
  completed: Object.freeze([]),
});

function assertValidStatusTransition(currentStatus, nextStatus) {
  if (!nextStatus || currentStatus === nextStatus) {
    return;
  }
  const allowed = VALID_BOOKING_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    const allowedDesc = allowed.length > 0 ? allowed.join(', ') : 'none (terminal state)';
    throw new AppError(
      `Invalid booking status transition from '${currentStatus}' to '${nextStatus}'. Allowed transitions: ${allowedDesc}.`,
      422
    );
  }
}

/**
 * Generate the next unique booking reference (TZ-1001, TZ-1002, ...)
 * using the atomic PostgreSQL sequence booking_reference_seq to prevent
 * duplicate reference race conditions under concurrent requests.
 */
const generateReference = async (client = pool) => {
  const result = await client.query("SELECT nextval('booking_reference_seq') AS next_ref");
  const nextNum = result.rows[0]?.next_ref;
  if (nextNum === undefined || nextNum === null) {
    throw new AppError('Failed to allocate a unique booking reference.', 500);
  }
  return `TZ-${nextNum}`;
};

/**
 * Normalize a DATE value (canonical YYYY-MM-DD string or legacy Date instance)
 * into a canonical 'YYYY-MM-DD' calendar date string.
 */
const toIsoDateOnly = (value) => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const match = /^(\d{4}-\d{2}-\d{2})$/.exec(trimmed);
    if (match) return match[1];
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value || '').trim();
};

/**
 * Calculate number of calendar nights between two YYYY-MM-DD dates in UTC
 * so timezone offsets and DST transitions never skew night counts.
 */
const calculateNights = (checkIn, checkOut) => {
  const startIso = toIsoDateOnly(checkIn);
  const endIso = toIsoDateOnly(checkOut);
  const startMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startIso);
  const endMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endIso);
  if (!startMatch || !endMatch) return 0;

  const startUtc = Date.UTC(Number(startMatch[1]), Number(startMatch[2]) - 1, Number(startMatch[3]));
  const endUtc = Date.UTC(Number(endMatch[1]), Number(endMatch[2]) - 1, Number(endMatch[3]));
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.round((endUtc - startUtc) / msPerDay);
};

/**
 * Check for overlapping bookings on a room.
 * Excludes cancelled bookings.
 */
const checkOverlap = async (roomId, checkIn, checkOut, excludeBookingId = null) => {
  let query = `
    SELECT id, reference, check_in, check_out, status
    FROM bookings
    WHERE room_id = $1
      AND status NOT IN ('cancelled')
      AND check_in < $3
      AND check_out > $2
  `;
  const params = [roomId, checkIn, checkOut];

  if (excludeBookingId) {
    query += ' AND id != $4';
    params.push(excludeBookingId);
  }

  const result = await pool.query(query, params);
  return result.rows;
};

/**
 * Get all bookings with optional filtering and pagination.
 */
const getAllBookings = async ({ search, status, page = 1, limit = 50 }) => {
  const offset = (page - 1) * limit;
  let countQuery = `
    SELECT COUNT(*) AS total
    FROM bookings b
    JOIN rooms r ON b.room_id = r.id
    WHERE 1=1
  `;
  let dataQuery = `
    SELECT b.*, r.room_number, r.name AS room_name, r.type AS room_type
    FROM bookings b
    JOIN rooms r ON b.room_id = r.id
    WHERE 1=1
  `;
  const params = [];
  let paramIndex = 1;

  if (search) {
    const searchClause = ` AND (b.reference ILIKE $${paramIndex} OR b.guest_name ILIKE $${paramIndex} OR b.guest_email ILIKE $${paramIndex} OR r.room_number ILIKE $${paramIndex})`;
    countQuery += searchClause;
    dataQuery += searchClause;
    params.push(`%${search}%`);
    paramIndex++;
  }

  if (status && status !== 'all') {
    const statusClause = ` AND b.status = $${paramIndex}`;
    countQuery += statusClause;
    dataQuery += statusClause;
    params.push(status);
    paramIndex++;
  }

  dataQuery += ` ORDER BY b.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;

  const countResult = await pool.query(countQuery, params);
  const total = parseInt(countResult.rows[0]?.total || 0, 10);

  const dataParams = [...params, limit, offset];
  const dataResult = await pool.query(dataQuery, dataParams);

  return {
    bookings: dataResult.rows,
    pagination: {
      page: parseInt(page, 10),
      limit: parseInt(limit, 10),
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

/**
 * Get a single booking by ID (with room info).
 */
const getBookingById = async (id) => {
  const result = await pool.query(
    `SELECT b.*, r.room_number, r.name AS room_name, r.type AS room_type, r.price_per_night, r.capacity
     FROM bookings b
     JOIN rooms r ON b.room_id = r.id
     WHERE b.id = $1`,
    [id]
  );

  if (result.rows.length === 0) {
    throw new AppError('Booking not found.', 404);
  }

  return result.rows[0];
};

/**
 * Create a new booking with transactional locking and availability validation.
 */
const createBooking = async (bookingData) => {
  const {
    room_id,
    user_id,
    guest_name,
    guest_email,
    guest_phone,
    guest_count = 1,
    check_in,
    check_out,
    status = 'pending',
    notes,
  } = bookingData;

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Lock room row for update to prevent concurrent double-booking race condition
    const roomResult = await client.query('SELECT * FROM rooms WHERE id = $1 FOR UPDATE', [room_id]);
    if (roomResult.rows.length === 0) {
      throw new AppError('Selected room was not found.', 404);
    }

    const room = roomResult.rows[0];

    // 2. Validate room status
    if (room.status !== 'active') {
      throw new AppError('Room is not currently active for reservations (under maintenance or inactive).', 400);
    }

    // 3. Validate capacity
    const numGuests = parseInt(guest_count, 10);
    if (room.capacity && numGuests > room.capacity) {
      throw new AppError(
        `Guest count (${numGuests}) exceeds room capacity (${room.capacity} maximum).`,
        400
      );
    }

    // 4. Validate dates
    const nights = calculateNights(check_in, check_out);
    if (nights <= 0) {
      throw new AppError('Check-out date must be strictly after check-in date.', 400);
    }

    // 5. Check overlapping active bookings
    const overlapResult = await client.query(
      `SELECT id, reference, check_in, check_out
       FROM bookings
       WHERE room_id = $1
         AND status NOT IN ('cancelled')
         AND check_in < $3
         AND check_out > $2`,
      [room_id, check_in, check_out]
    );

    if (overlapResult.rows.length > 0) {
      throw new AppError(
        'Room is not available for the requested dates. A conflicting reservation already exists.',
        409
      );
    }

    // 6. Calculate total amount
    const total_amount = (nights * parseFloat(room.price_per_night)).toFixed(2);

    // 6b. Resolve relational user_id (FK to users.id; nullable for walk-in guests)
    let resolvedUserId = null;
    if (user_id !== undefined && user_id !== null && user_id !== '') {
      const parsedUserId = Number(user_id);
      if (!Number.isInteger(parsedUserId) || parsedUserId < 1) {
        throw new AppError('Invalid user_id. Must be a positive integer.', 400);
      }
      const userCheck = await client.query('SELECT id FROM users WHERE id = $1', [parsedUserId]);
      if (!userCheck.rows || userCheck.rows.length === 0) {
        throw new AppError('Referenced user account does not exist.', 400);
      }
      resolvedUserId = parsedUserId;
    } else if (guest_email && String(guest_email).trim() !== '') {
      const matchedUser = await client.query(
        'SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
        [String(guest_email).trim()]
      );
      if (matchedUser.rows && matchedUser.rows.length > 0) {
        resolvedUserId = matchedUser.rows[0].id;
      }
    }

    // 7. Generate concurrency-safe reference from PostgreSQL sequence
    const reference = await generateReference(client);

    // 8. Insert new booking
    const insertResult = await client.query(
      `INSERT INTO bookings (reference, room_id, user_id, guest_name, guest_email, guest_phone, guest_count, check_in, check_out, total_amount, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        reference,
        room_id,
        resolvedUserId,
        guest_name,
        guest_email || null,
        guest_phone || null,
        numGuests,
        check_in,
        check_out,
        total_amount,
        status,
        notes || '',
      ]
    );

    await client.query('COMMIT');

    return {
      ...insertResult.rows[0],
      room_number: room.room_number,
      room_name: room.name,
      room_type: room.type,
      nights,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Update an existing booking with transactional locking, transition enforcement,
 * and availability re-checking on room/date modifications or reactivation.
 */
const updateBooking = async (id, bookingData) => {
  const {
    room_id,
    guest_name,
    guest_email,
    guest_phone,
    guest_count,
    check_in,
    check_out,
    status,
    notes,
  } = bookingData;

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Lock the existing booking row first to serialize concurrent mutations on this booking
    const existingRes = await client.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id]);
    if (!existingRes.rows || existingRes.rows.length === 0) {
      throw new AppError('Booking not found.', 404);
    }
    const existing = existingRes.rows[0];

    const existingCheckIn = toIsoDateOnly(existing.check_in);
    const existingCheckOut = toIsoDateOnly(existing.check_out);
    const finalRoomId = room_id !== undefined ? parseInt(room_id, 10) : existing.room_id;
    const finalCheckIn = check_in !== undefined ? toIsoDateOnly(check_in) : existingCheckIn;
    const finalCheckOut = check_out !== undefined ? toIsoDateOnly(check_out) : existingCheckOut;
    const finalGuestCount = guest_count !== undefined ? parseInt(guest_count, 10) : existing.guest_count;
    const finalStatus = status || existing.status;

    // 2. Enforce booking status transition lifecycle rules
    assertValidStatusTransition(existing.status, finalStatus);

    // 2b. Protect finalized completed bookings against structural room/date/guest_count edits
    if (existing.status === 'completed') {
      const structuralChangeAttempted =
        (room_id !== undefined && Number(finalRoomId) !== Number(existing.room_id)) ||
        (check_in !== undefined && finalCheckIn !== existingCheckIn) ||
        (check_out !== undefined && finalCheckOut !== existingCheckOut) ||
        (guest_count !== undefined && Number(finalGuestCount) !== Number(existing.guest_count));

      if (structuralChangeAttempted) {
        throw new AppError(
          'Completed bookings are finalized and cannot change room, dates, or guest count.',
          422
        );
      }
    }

    // 3. Lock involved room row(s) in deterministic ascending ID order to avoid deadlocks
    const roomIdsToLock = Array.from(new Set([Number(existing.room_id), Number(finalRoomId)])).sort((a, b) => a - b);
    let room = null;
    for (const lockRoomId of roomIdsToLock) {
      const rRes = await client.query('SELECT * FROM rooms WHERE id = $1 FOR UPDATE', [lockRoomId]);
      if (lockRoomId === Number(finalRoomId)) {
        room = rRes.rows[0] || null;
      }
    }

    if (!room) {
      throw new AppError('Selected room was not found.', 404);
    }

    // 4. Validate capacity
    if (room.capacity && finalGuestCount > room.capacity) {
      throw new AppError(
        `Guest count (${finalGuestCount}) exceeds room capacity (${room.capacity} maximum).`,
        400
      );
    }

    // 5. Validate date sequence
    const nights = calculateNights(finalCheckIn, finalCheckOut);
    if (nights <= 0) {
      throw new AppError('Check-out date must be strictly after check-in date.', 400);
    }

    // 6. Re-validate room availability when room/dates changed OR when reactivating a cancelled booking
    const isReactivating = existing.status === 'cancelled' && finalStatus !== 'cancelled';
    const roomOrDatesChanged = Boolean(room_id !== undefined || check_in !== undefined || check_out !== undefined);

    if (finalStatus !== 'cancelled' && (roomOrDatesChanged || isReactivating)) {
      if (room.status !== 'active') {
        throw new AppError(
          `Cannot assign or reactivate booking: room is currently '${room.status}'.`,
          400
        );
      }

      const overlapResult = await client.query(
        `SELECT id, reference, check_in, check_out
         FROM bookings
         WHERE room_id = $1
           AND id != $4
           AND status NOT IN ('cancelled')
           AND check_in < $3
           AND check_out > $2`,
        [finalRoomId, finalCheckIn, finalCheckOut, id]
      );

      if (overlapResult.rows.length > 0) {
        throw new AppError(
          isReactivating
            ? 'Cannot reactivate cancelled booking: an overlapping reservation already exists for these dates.'
            : 'Room is not available for the updated dates. A conflicting reservation already exists.',
          409
        );
      }
    }

    // 7. Recalculate amount
    const total_amount = (nights * parseFloat(room.price_per_night)).toFixed(2);

    const updateResult = await client.query(
      `UPDATE bookings SET
         room_id = COALESCE($1, room_id),
         guest_name = COALESCE($2, guest_name),
         guest_email = COALESCE($3, guest_email),
         guest_phone = COALESCE($4, guest_phone),
         guest_count = COALESCE($5, guest_count),
         check_in = COALESCE($6, check_in),
         check_out = COALESCE($7, check_out),
         total_amount = $8,
         status = COALESCE($9, status),
         notes = COALESCE($10, notes),
         updated_at = CURRENT_TIMESTAMP
       WHERE id = $11
       RETURNING *`,
      [room_id, guest_name, guest_email, guest_phone, guest_count, check_in, check_out, total_amount, status, notes, id]
    );

    await client.query('COMMIT');

    return {
      ...updateResult.rows[0],
      room_number: room.room_number,
      room_name: room.name,
      room_type: room.type,
      nights,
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
};

/**
 * Update booking status transactionally with transition validation and
 * room availability re-verification on reactivation.
 */
const updateBookingStatus = async (id, status) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Lock booking row
    const existingRes = await client.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id]);
    if (!existingRes.rows || existingRes.rows.length === 0) {
      throw new AppError('Booking not found.', 404);
    }
    const existing = existingRes.rows[0];

    // 2. Enforce allowed lifecycle transitions
    assertValidStatusTransition(existing.status, status);

    // 3. If reactivating a cancelled booking, lock the room and verify room status + non-overlap
    if (existing.status === 'cancelled' && status !== 'cancelled') {
      const roomRes = await client.query('SELECT * FROM rooms WHERE id = $1 FOR UPDATE', [existing.room_id]);
      if (!roomRes.rows || roomRes.rows.length === 0) {
        throw new AppError('Associated room was not found.', 404);
      }
      const room = roomRes.rows[0];
      if (room.status !== 'active') {
        throw new AppError(
          `Cannot reactivate cancelled booking because room status is '${room.status}'.`,
          400
        );
      }

      const overlapResult = await client.query(
        `SELECT id, reference, check_in, check_out
         FROM bookings
         WHERE room_id = $1
           AND id != $4
           AND status NOT IN ('cancelled')
           AND check_in < $3
           AND check_out > $2`,
        [existing.room_id, existing.check_in, existing.check_out, id]
      );

      if (overlapResult.rows.length > 0) {
        throw new AppError(
          'Cannot reactivate cancelled booking: an overlapping active reservation already exists for these dates.',
          409
        );
      }
    }

    // 4. Perform status update inside the same transaction
    const result = await client.query(
      'UPDATE bookings SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
      [status, id]
    );

    await client.query('COMMIT');
    return result.rows[0];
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
};

/**
 * Get booking statistics overview for dashboard.
 */
const getBookingStats = async () => {
  const today = new Date().toISOString().split('T')[0];

  const pendingResult = await pool.query(
    "SELECT COUNT(*) AS count FROM bookings WHERE status = 'pending'"
  );

  const confirmedResult = await pool.query(
    "SELECT COUNT(*) AS count FROM bookings WHERE status = 'confirmed'"
  );

  const todayCheckInsResult = await pool.query(
    "SELECT COUNT(*) AS count FROM bookings WHERE check_in = $1 AND status NOT IN ('cancelled')",
    [today]
  );

  const todayCheckOutsResult = await pool.query(
    "SELECT COUNT(*) AS count FROM bookings WHERE check_out = $1 AND status NOT IN ('cancelled')",
    [today]
  );

  const totalResult = await pool.query('SELECT COUNT(*) AS count FROM bookings');

  return {
    total_bookings: parseInt(totalResult.rows[0]?.count || 0, 10),
    pending_bookings: parseInt(pendingResult.rows[0]?.count || 0, 10),
    confirmed_bookings: parseInt(confirmedResult.rows[0]?.count || 0, 10),
    today_check_ins: parseInt(todayCheckInsResult.rows[0]?.count || 0, 10),
    today_check_outs: parseInt(todayCheckOutsResult.rows[0]?.count || 0, 10),
  };
};

module.exports = {
  getAllBookings,
  getBookingById,
  createBooking,
  updateBooking,
  updateBookingStatus,
  getBookingStats,
  checkOverlap,
  generateReference,
  VALID_BOOKING_TRANSITIONS,
};
