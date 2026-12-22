/**
 * Booking Service for TENZAL Luxury Resort
 *
 * Booking Policies (configurable via environment variables):
 * - BOOKING_MAX_STAY_NIGHTS       (default: 30 nights)
 * - BOOKING_MAX_ADVANCE_DAYS      (default: 540 days / ~18 months)
 * - BOOKING_MAX_PENDING_PER_GUEST (default: 3 concurrent pending reservations)
 * - BOOKING_CANCEL_CUTOFF_HOURS   (default: 24 hours before check-in for guest cancellation of confirmed bookings)
 */

const pool = require('../config/db');
const { AppError } = require('../middleware/errorHandler');
const { getResortTodayIso } = require('../config/envConfig');
const { escapeLikePattern } = require('../validators/commonValidator');
const emailService = require('./emailService');

function getBookingPolicy(env = process.env) {
  return {
    maxStayNights: Math.max(1, Number.parseInt(env.BOOKING_MAX_STAY_NIGHTS || '30', 10) || 30),
    maxAdvanceDays: Math.max(30, Number.parseInt(env.BOOKING_MAX_ADVANCE_DAYS || '540', 10) || 540),
    maxPendingPerGuest: Math.max(1, Number.parseInt(env.BOOKING_MAX_PENDING_PER_GUEST || '3', 10) || 3),
    guestCancelCutoffHours: Math.max(0, Number.parseInt(env.BOOKING_CANCEL_CUTOFF_HOURS || '24', 10) || 24),
  };
}

/**
 * Allowed booking lifecycle status transitions.
 * - pending     -> confirmed | cancelled
 * - confirmed   -> checked_in | completed | cancelled
 * - checked_in  -> checked_out | completed
 * - checked_out -> completed
 * - cancelled   -> pending | confirmed (admin/staff reactivation requires room lock & availability check)
 * - completed   -> terminal state
 */
const VALID_BOOKING_TRANSITIONS = Object.freeze({
  pending: Object.freeze(['confirmed', 'cancelled']),
  confirmed: Object.freeze(['checked_in', 'completed', 'cancelled']),
  checked_in: Object.freeze(['checked_out', 'completed']),
  checked_out: Object.freeze(['completed']),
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
      422,
      'INVALID_TRANSITION'
    );
  }
}

/**
 * Generate the next unique booking reference (TZ-1001, TZ-1002, ...)
 * using atomic PostgreSQL sequence booking_reference_seq.
 */
const generateReference = async (client = pool) => {
  const result = await client.query("SELECT nextval('booking_reference_seq') AS next_ref");
  const nextNum = result.rows[0]?.next_ref;
  if (nextNum === undefined || nextNum === null) {
    throw new AppError('Failed to allocate a unique booking reference.', 500);
  }
  return `TZ-${nextNum}`;
};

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

function computeTotalCentsAmount(nights, pricePerNight) {
  const rateCents = Math.round(parseFloat(pricePerNight) * 100);
  return ((nights * rateCents) / 100).toFixed(2);
}

/**
 * Validate booking date window against configurable resort policy
 * (past-date prevention, maximum stay duration, maximum advance horizon).
 */
function assertBookingDatePolicy(checkInIso, checkOutIso, { allowPastDates = false } = {}) {
  const policy = getBookingPolicy();
  const nights = calculateNights(checkInIso, checkOutIso);
  if (nights <= 0) {
    throw new AppError('Check-out date must be strictly after check-in date.', 400);
  }

  if (nights > policy.maxStayNights) {
    throw new AppError(
      `Stay duration (${nights} nights) exceeds the maximum allowed reservation length of ${policy.maxStayNights} nights.`,
      400
    );
  }

  const resortToday = getResortTodayIso();
  if (!allowPastDates && checkInIso < resortToday) {
    throw new AppError(
      `Check-in date (${checkInIso}) cannot be in the past. Resort current date is ${resortToday}.`,
      400
    );
  }

  const advanceDays = calculateNights(resortToday, checkInIso);
  if (advanceDays > policy.maxAdvanceDays) {
    throw new AppError(
      `Check-in date cannot be more than ${policy.maxAdvanceDays} days in advance.`,
      400
    );
  }

  return nights;
}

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
 * Get all bookings (Admin/Staff) with optional search, status filter, and pagination.
 */
const getAllBookings = async ({ search, status, page = 1, limit = 20 }) => {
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
    const escaped = escapeLikePattern(search);
    const searchClause = ` AND (b.reference ILIKE $${paramIndex} ESCAPE '\\' OR b.guest_name ILIKE $${paramIndex} ESCAPE '\\' OR b.guest_email ILIKE $${paramIndex} ESCAPE '\\' OR r.room_number ILIKE $${paramIndex} ESCAPE '\\')`;
    countQuery += searchClause;
    dataQuery += searchClause;
    params.push(`%${escaped}%`);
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
 * Get bookings belonging exclusively to the authenticated user (GET /api/bookings/my-bookings).
 */
const getMyBookings = async (userId, { status, page = 1, limit = 20 } = {}) => {
  const offset = (page - 1) * limit;
  const params = [Number(userId)];
  let whereClause = 'WHERE b.user_id = $1';
  let paramIndex = 2;

  if (status && status !== 'all') {
    whereClause += ` AND b.status = $${paramIndex}`;
    params.push(status);
    paramIndex++;
  }

  const countRes = await pool.query(
    `SELECT COUNT(*) AS total
     FROM bookings b
     JOIN rooms r ON b.room_id = r.id
     ${whereClause}`,
    params
  );
  const total = parseInt(countRes.rows[0]?.total || 0, 10);

  const dataRes = await pool.query(
    `SELECT b.*, r.room_number, r.name AS room_name, r.type AS room_type,
            r.image_url AS room_image_url, r.capacity AS room_capacity,
            r.price_per_night AS current_room_price
     FROM bookings b
     JOIN rooms r ON b.room_id = r.id
     ${whereClause}
     ORDER BY b.check_in DESC, b.created_at DESC
     LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
    [...params, limit, offset]
  );

  const bookings = (dataRes.rows || []).map((row) => ({
    ...row,
    nights: calculateNights(row.check_in, row.check_out),
  }));

  return {
    bookings,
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
    `SELECT b.*, r.room_number, r.name AS room_name, r.type AS room_type, r.price_per_night, r.capacity, r.image_url AS room_image_url
     FROM bookings b
     JOIN rooms r ON b.room_id = r.id
     WHERE b.id = $1`,
    [id]
  );

  if (result.rows.length === 0) {
    throw new AppError('Booking not found.', 404);
  }

  const row = result.rows[0];
  return {
    ...row,
    nights: calculateNights(row.check_in, row.check_out),
  };
};

/**
 * Create a new booking with transactional locking, date/abuse policy enforcement,
 * and authoritative server-side pricing snapshot.
 */
const createBooking = async (bookingData, { actorRole = 'guest' } = {}) => {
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

  const isPrivileged = ['admin', 'staff'].includes(String(actorRole || '').toLowerCase());
  const policy = getBookingPolicy();
  const checkInIso = toIsoDateOnly(check_in);
  const checkOutIso = toIsoDateOnly(check_out);

  // Enforce past-date, max-stay, and advance-horizon policy
  const nights = assertBookingDatePolicy(checkInIso, checkOutIso, { allowPastDates: false });

  const client = await pool.connect();
  let createdBooking;
  let room;

  try {
    await client.query('BEGIN');

    // 1. Lock room row for update to prevent concurrent double-booking race condition
    const roomResult = await client.query('SELECT * FROM rooms WHERE id = $1 FOR UPDATE', [room_id]);
    if (roomResult.rows.length === 0) {
      throw new AppError('Selected room was not found.', 404);
    }

    room = roomResult.rows[0];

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

    // 4. Resolve relational user_id safely (walk-in email auto-link ONLY for verified accounts!)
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
    } else if (isPrivileged && guest_email && String(guest_email).trim() !== '' && !pool.isMemoryMode()) {
      // Only auto-link walk-in bookings to an email-verified account to prevent walk-in takeover
      const matchedUser = await client.query(
        'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND email_verified = TRUE LIMIT 1',
        [String(guest_email).trim()]
      );
      if (matchedUser.rows && matchedUser.rows.length > 0) {
        resolvedUserId = matchedUser.rows[0].id;
      }
    }

    // 5. Enforce pending-booking limit per guest to prevent inventory hoarding
    if (!isPrivileged && resolvedUserId !== null && !pool.isMemoryMode()) {
      const pendingRes = await client.query(
        `SELECT COUNT(*)::int AS cnt
         FROM bookings
         WHERE user_id = $1
           AND status = 'pending'`,
        [resolvedUserId]
      );
      const pendingCount = Number(pendingRes.rows[0]?.cnt || 0);
      if (pendingCount >= policy.maxPendingPerGuest) {
        throw new AppError(
          `You already have ${pendingCount} pending reservation(s). Maximum allowed concurrent pending bookings is ${policy.maxPendingPerGuest}.`,
          422
        );
      }
    }

    // 6. Check overlapping active bookings
    const overlapResult = await client.query(
      `SELECT id, reference, check_in, check_out
       FROM bookings
       WHERE room_id = $1
         AND status NOT IN ('cancelled')
         AND check_in < $3
         AND check_out > $2`,
      [room_id, checkInIso, checkOutIso]
    );

    if (overlapResult.rows.length > 0) {
      throw new AppError(
        'Room is not available for the requested dates. A conflicting reservation already exists.',
        409,
        'BOOKING_CONFLICT'
      );
    }

    // 7. Calculate authoritative server-side total in integer cents & snapshot room rate
    const bookedPricePerNight = parseFloat(room.price_per_night).toFixed(2);
    const total_amount = computeTotalCentsAmount(nights, bookedPricePerNight);

    // 8. Generate concurrency-safe reference from PostgreSQL sequence
    const reference = await generateReference(client);

    // 9. Insert new booking
    const insertSql = pool.isMemoryMode()
      ? `INSERT INTO bookings (reference, room_id, user_id, guest_name, guest_email, guest_phone, guest_count, check_in, check_out, total_amount, status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING *`
      : `INSERT INTO bookings (reference, room_id, user_id, guest_name, guest_email, guest_phone, guest_count, check_in, check_out, booked_price_per_night, total_amount, status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING *`;

    const insertParams = pool.isMemoryMode()
      ? [
          reference,
          room_id,
          resolvedUserId,
          guest_name.trim(),
          guest_email ? guest_email.trim().toLowerCase() : null,
          guest_phone ? guest_phone.trim() : null,
          numGuests,
          checkInIso,
          checkOutIso,
          total_amount,
          status,
          notes || '',
        ]
      : [
          reference,
          room_id,
          resolvedUserId,
          guest_name.trim(),
          guest_email ? guest_email.trim().toLowerCase() : null,
          guest_phone ? guest_phone.trim() : null,
          numGuests,
          checkInIso,
          checkOutIso,
          bookedPricePerNight,
          total_amount,
          status,
          notes || '',
        ];

    const insertResult = await client.query(insertSql, insertParams);
    createdBooking = insertResult.rows[0];

    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors on dropped connections
    }
    throw error;
  } finally {
    client.release();
  }

  const enriched = {
    ...createdBooking,
    room_number: room.room_number,
    room_name: room.name,
    room_type: room.type,
    nights,
  };

  if (enriched.guest_email) {
    emailService
      .sendBookingConfirmationEmail({
        to: enriched.guest_email,
        name: enriched.guest_name,
        booking: enriched,
      })
      .catch(() => {});
  }

  return enriched;
};

/**
 * Update an existing booking transactionally.
 * HISTORICAL PRICE INTEGRITY GUARANTEE:
 * - Notes-only, guest-detail-only, or status-only edits NEVER recalculate or alter `total_amount`.
 * - Completed or checked-out bookings NEVER have their structural fields or `total_amount` rewritten.
 * - `total_amount` is ONLY recalculated when `room_id`, `check_in`, or `check_out` actually changes.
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

    // 1. Lock the existing booking row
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

    const roomActuallyChanged = Number(finalRoomId) !== Number(existing.room_id);
    const datesActuallyChanged = finalCheckIn !== existingCheckIn || finalCheckOut !== existingCheckOut;
    const guestCountActuallyChanged = Number(finalGuestCount) !== Number(existing.guest_count);

    // 2b. Protect finalized bookings (completed / checked_out) against structural changes
    if (existing.status === 'completed' || existing.status === 'checked_out') {
      if (roomActuallyChanged || datesActuallyChanged || guestCountActuallyChanged) {
        throw new AppError(
          'Finalized bookings cannot change room, dates, or guest count.',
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

    // 5. Validate date sequence (and max-stay policy when dates changed)
    const nights = calculateNights(finalCheckIn, finalCheckOut);
    if (nights <= 0) {
      throw new AppError('Check-out date must be strictly after check-in date.', 400);
    }
    if (datesActuallyChanged) {
      const policy = getBookingPolicy();
      if (nights > policy.maxStayNights) {
        throw new AppError(
          `Stay duration (${nights} nights) exceeds the maximum allowed reservation length of ${policy.maxStayNights} nights.`,
          400
        );
      }
    }

    // 6. Re-validate room availability when room/dates changed OR when reactivating a cancelled booking
    const isReactivating = existing.status === 'cancelled' && finalStatus !== 'cancelled';

    if (finalStatus !== 'cancelled' && (roomActuallyChanged || datesActuallyChanged || isReactivating)) {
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
          409,
          'BOOKING_CONFLICT'
        );
      }
    }

    // 7. Preserve historical total_amount unless room or dates actually changed on a non-finalized booking!
    let totalAmountToSave = Number(existing.total_amount).toFixed(2);
    let rateToSave = existing.booked_price_per_night
      ? Number(existing.booked_price_per_night).toFixed(2)
      : parseFloat(room.price_per_night).toFixed(2);

    if (roomActuallyChanged) {
      // Room changed -> use new room's current rate
      rateToSave = parseFloat(room.price_per_night).toFixed(2);
      totalAmountToSave = computeTotalCentsAmount(nights, rateToSave);
    } else if (datesActuallyChanged) {
      // Same room, dates changed -> recalculate using preserved booked rate (fallback to room rate)
      const effectiveRate = existing.booked_price_per_night || room.price_per_night;
      rateToSave = parseFloat(effectiveRate).toFixed(2);
      totalAmountToSave = computeTotalCentsAmount(nights, rateToSave);
    }

    const updateSql = pool.isMemoryMode()
      ? `UPDATE bookings SET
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
         RETURNING *`
      : `UPDATE bookings SET
           room_id = COALESCE($1, room_id),
           guest_name = COALESCE($2, guest_name),
           guest_email = COALESCE($3, guest_email),
           guest_phone = COALESCE($4, guest_phone),
           guest_count = COALESCE($5, guest_count),
           check_in = COALESCE($6, check_in),
           check_out = COALESCE($7, check_out),
           booked_price_per_night = $8,
           total_amount = $9,
           status = COALESCE($10, status),
           notes = COALESCE($11, notes),
           updated_at = CURRENT_TIMESTAMP
         WHERE id = $12
         RETURNING *`;

    const updateParams = pool.isMemoryMode()
      ? [
          room_id,
          guest_name ? guest_name.trim() : undefined,
          guest_email ? guest_email.trim().toLowerCase() : undefined,
          guest_phone ? guest_phone.trim() : undefined,
          guest_count,
          check_in ? finalCheckIn : undefined,
          check_out ? finalCheckOut : undefined,
          totalAmountToSave,
          status,
          notes,
          id,
        ]
      : [
          room_id,
          guest_name ? guest_name.trim() : undefined,
          guest_email ? guest_email.trim().toLowerCase() : undefined,
          guest_phone ? guest_phone.trim() : undefined,
          guest_count,
          check_in ? finalCheckIn : undefined,
          check_out ? finalCheckOut : undefined,
          rateToSave,
          totalAmountToSave,
          status,
          notes,
          id,
        ];

    const updateResult = await client.query(updateSql, updateParams);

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
 * Update booking status transactionally (Admin/Staff).
 */
const updateBookingStatus = async (id, status, { actorUserId = null, reason = null } = {}) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const existingRes = await client.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id]);
    if (!existingRes.rows || existingRes.rows.length === 0) {
      throw new AppError('Booking not found.', 404);
    }
    const existing = existingRes.rows[0];

    assertValidStatusTransition(existing.status, status);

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
          409,
          'BOOKING_CONFLICT'
        );
      }
    }

    let result;
    if (pool.isMemoryMode()) {
      result = await client.query(
        'UPDATE bookings SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
        [status, id]
      );
    } else if (status === 'cancelled') {
      result = await client.query(
        `UPDATE bookings
         SET status = $1,
             cancelled_at = CURRENT_TIMESTAMP,
             cancellation_reason = COALESCE($2, cancellation_reason),
             cancelled_by = COALESCE($3, cancelled_by),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $4
         RETURNING *`,
        [status, reason ? String(reason).trim().slice(0, 500) : null, actorUserId, id]
      );
    } else if (status === 'checked_in') {
      result = await client.query(
        `UPDATE bookings
         SET status = $1,
             checked_in_at = COALESCE(checked_in_at, CURRENT_TIMESTAMP),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
         RETURNING *`,
        [status, id]
      );
    } else if (status === 'checked_out' || status === 'completed') {
      result = await client.query(
        `UPDATE bookings
         SET status = $1,
             checked_out_at = COALESCE(checked_out_at, CURRENT_TIMESTAMP),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
         RETURNING *`,
        [status, id]
      );
    } else {
      result = await client.query(
        'UPDATE bookings SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
        [status, id]
      );
    }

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
 * Guest or Staff booking cancellation (PATCH /api/bookings/:id/cancel).
 * Enforces ownership, non-repeatability, terminal protection, and documented cancellation policy.
 */
const cancelBooking = async (id, { actorUserId, actorRole, reason = null }) => {
  const isPrivileged = ['admin', 'staff'].includes(String(actorRole || '').toLowerCase());
  const policy = getBookingPolicy();
  const cleanReason =
    reason && String(reason).trim() !== ''
      ? String(reason).trim().slice(0, 500)
      : isPrivileged
        ? 'Cancelled by resort staff'
        : 'Cancelled by guest';

  const client = await pool.connect();
  let updatedRow;

  try {
    await client.query('BEGIN');

    const existingRes = await client.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id]);
    if (!existingRes.rows || existingRes.rows.length === 0) {
      throw new AppError('Booking not found.', 404);
    }
    const existing = existingRes.rows[0];

    // 1. Strict ownership check for non-staff/admin
    if (!isPrivileged) {
      if (existing.user_id === null || existing.user_id === undefined || Number(existing.user_id) !== Number(actorUserId)) {
        throw new AppError('Access denied. You do not have permission to cancel this booking.', 403);
      }
    }

    // 2. Reject already-cancelled bookings (prevent repeated cancellation)
    if (existing.status === 'cancelled') {
      throw new AppError('This booking has already been cancelled.', 409, 'TERMINAL_STATE');
    }

    // 3. Prevent cancelling completed, checked-in, or checked-out stays
    if (['completed', 'checked_in', 'checked_out'].includes(existing.status)) {
      throw new AppError(
        `Bookings in '${existing.status}' status cannot be cancelled.`,
        422,
        'INVALID_TRANSITION'
      );
    }

    // 4. Guest cancellation policy for confirmed stays:
    //    Pending bookings may be cancelled anytime.
    //    Confirmed bookings require cancellation at least GUEST_CANCEL_CUTOFF_HOURS before check-in day (00:00 resort time).
    if (!isPrivileged && existing.status === 'confirmed' && policy.guestCancelCutoffHours > 0) {
      const checkInIso = toIsoDateOnly(existing.check_in);
      const checkInStartMs = Date.parse(`${checkInIso}T00:00:00+05:30`);
      const cutoffMs = policy.guestCancelCutoffHours * 60 * 60 * 1000;
      if (!Number.isNaN(checkInStartMs) && Date.now() > checkInStartMs - cutoffMs) {
        throw new AppError(
          `Confirmed bookings can only be self-cancelled at least ${policy.guestCancelCutoffHours} hours before check-in. Please contact resort reception for assistance.`,
          422,
          'CANCELLATION_POLICY_VIOLATION'
        );
      }
    }

    const updateSql = pool.isMemoryMode()
      ? 'UPDATE bookings SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *'
      : `UPDATE bookings
         SET status = 'cancelled',
             cancelled_at = CURRENT_TIMESTAMP,
             cancellation_reason = $1,
             cancelled_by = $2,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $3
         RETURNING *`;

    const updateParams = pool.isMemoryMode()
      ? ['cancelled', id]
      : [cleanReason, actorUserId || null, id];

    const res = await client.query(updateSql, updateParams);
    updatedRow = res.rows[0];

    await client.query('COMMIT');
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

  if (updatedRow?.guest_email) {
    emailService
      .sendBookingCancellationEmail({
        to: updatedRow.guest_email,
        name: updatedRow.guest_name,
        booking: updatedRow,
        reason: cleanReason,
      })
      .catch(() => {});
  }

  return updatedRow;
};

/**
 * Get booking statistics overview for dashboard (using resort local date).
 */
const getBookingStats = async () => {
  const today = getResortTodayIso();

  if (!pool.isMemoryMode()) {
    const res = await pool.query(
      `SELECT
         COUNT(*)::int AS total_bookings,
         COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_bookings,
         COUNT(*) FILTER (WHERE status = 'confirmed')::int AS confirmed_bookings,
         COUNT(*) FILTER (WHERE status = 'checked_in')::int AS checked_in_bookings,
         COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_bookings,
         COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_bookings,
         COUNT(*) FILTER (WHERE check_in = $1 AND status NOT IN ('cancelled'))::int AS today_check_ins,
         COUNT(*) FILTER (WHERE check_out = $1 AND status NOT IN ('cancelled'))::int AS today_check_outs
       FROM bookings`,
      [today]
    );
    const row = res.rows[0] || {};
    return {
      total_bookings: Number(row.total_bookings || 0),
      pending_bookings: Number(row.pending_bookings || 0),
      confirmed_bookings: Number(row.confirmed_bookings || 0),
      checked_in_bookings: Number(row.checked_in_bookings || 0),
      completed_bookings: Number(row.completed_bookings || 0),
      cancelled_bookings: Number(row.cancelled_bookings || 0),
      today_check_ins: Number(row.today_check_ins || 0),
      today_check_outs: Number(row.today_check_outs || 0),
    };
  }

  const pendingResult = await pool.query("SELECT COUNT(*) AS count FROM bookings WHERE status = 'pending'");
  const confirmedResult = await pool.query("SELECT COUNT(*) AS count FROM bookings WHERE status = 'confirmed'");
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
  getMyBookings,
  getBookingById,
  createBooking,
  updateBooking,
  updateBookingStatus,
  cancelBooking,
  getBookingStats,
  checkOverlap,
  generateReference,
  getBookingPolicy,
  VALID_BOOKING_TRANSITIONS,
};
