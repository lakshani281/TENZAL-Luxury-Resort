/**
 * Room Service for TENZAL Luxury Resort
 */

const pool = require('../config/db');
const { AppError } = require('../middleware/errorHandler');
const { isValidDateString, escapeLikePattern } = require('../validators/commonValidator');

function sanitizeRoomForPublic(room) {
  if (!room) return room;
  const { notes, ...publicRoom } = room;
  return publicRoom;
}

function normalizeNullableNumber(value) {
  if (value === undefined) return undefined;
  if (value === null || String(value).trim() === '') return null;
  return Number(value);
}

/**
 * Get all rooms with optional filtering.
 * Public/guest callers receive active rooms without internal staff notes unless
 * privileged (admin/staff) access is explicitly flagged.
 */
const getAllRooms = async ({ search, status, includeInternal = false } = {}) => {
  let query = 'SELECT * FROM rooms WHERE 1=1';
  const params = [];
  let paramIndex = 1;

  if (search) {
    const escaped = escapeLikePattern(search);
    query += ` AND (room_number ILIKE $${paramIndex} ESCAPE '\\' OR name ILIKE $${paramIndex} ESCAPE '\\' OR type ILIKE $${paramIndex} ESCAPE '\\')`;
    params.push(`%${escaped}%`);
    paramIndex++;
  }

  const effectiveStatus = includeInternal ? status : (status && status !== 'all' ? status : 'active');
  if (effectiveStatus && effectiveStatus !== 'all') {
    query += ` AND status = $${paramIndex}`;
    params.push(effectiveStatus);
    paramIndex++;
  }

  query += ' ORDER BY room_number ASC';

  const result = await pool.query(query, params);
  return includeInternal ? result.rows : result.rows.map(sanitizeRoomForPublic);
};

/**
 * Get a single room by ID.
 */
const getRoomById = async (id, { includeInternal = false } = {}) => {
  const result = await pool.query('SELECT * FROM rooms WHERE id = $1', [id]);

  if (result.rows.length === 0) {
    throw new AppError('Room not found.', 404);
  }

  const room = result.rows[0];
  return includeInternal ? room : sanitizeRoomForPublic(room);
};

/**
 * Create a new room.
 */
const createRoom = async (roomData) => {
  const {
    room_number,
    name,
    description,
    type = 'Standard',
    price_per_night,
    capacity = 2,
    size_sqm,
    amenities,
    image_url,
    status = 'active',
    notes,
  } = roomData;

  const cleanRoomNumber = String(room_number).trim();
  const cleanName = String(name).trim();
  const cleanType = type ? String(type).trim() : 'Standard';
  const cleanSize = normalizeNullableNumber(size_sqm);
  const cleanPrice = Number(price_per_night).toFixed(2);
  const cleanImage =
    image_url && String(image_url).trim() !== ''
      ? String(image_url).trim()
      : 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80';

  const result = await pool.query(
    `INSERT INTO rooms (room_number, name, description, type, price_per_night, capacity, size_sqm, amenities, image_url, status, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [
      cleanRoomNumber,
      cleanName,
      description !== undefined && description !== null ? String(description).trim() : null,
      cleanType,
      cleanPrice,
      Number(capacity),
      cleanSize ?? null,
      amenities || null,
      cleanImage,
      status,
      notes !== undefined && notes !== null ? String(notes).trim() : null,
    ]
  );

  return result.rows[0];
};

/**
 * Ensure taking a room inactive does not orphan a currently checked-in guest.
 */
async function assertSafeRoomDeactivation(roomId, nextStatus) {
  if (nextStatus !== 'inactive' || pool.isMemoryMode()) return;

  const activeStayRes = await pool.query(
    `SELECT id, reference
     FROM bookings
     WHERE room_id = $1
       AND status IN ('checked_in')
     LIMIT 1`,
    [roomId]
  );

  if (activeStayRes.rows && activeStayRes.rows.length > 0) {
    throw new AppError(
      `Cannot mark room inactive while booking ${activeStayRes.rows[0].reference} is currently checked in. Check out or reassign the guest first.`,
      409
    );
  }
}

/**
 * Update an existing room.
 */
const updateRoom = async (id, roomData) => {
  await getRoomById(id, { includeInternal: true });

  const {
    room_number,
    name,
    description,
    type,
    price_per_night,
    capacity,
    size_sqm,
    amenities,
    image_url,
    status,
    notes,
  } = roomData;

  if (status !== undefined) {
    await assertSafeRoomDeactivation(id, status);
  }

  const cleanRoomNumber = room_number !== undefined ? String(room_number).trim() : undefined;
  const cleanName = name !== undefined ? String(name).trim() : undefined;
  const cleanType = type !== undefined ? String(type).trim() : undefined;
  const cleanPrice = price_per_night !== undefined ? Number(price_per_night).toFixed(2) : undefined;
  const cleanCapacity = capacity !== undefined ? Number(capacity) : undefined;
  const cleanSize = normalizeNullableNumber(size_sqm);
  const cleanImage =
    image_url !== undefined && image_url !== null && String(image_url).trim() !== ''
      ? String(image_url).trim()
      : undefined;

  const result = await pool.query(
    `UPDATE rooms SET
       room_number = COALESCE($1, room_number),
       name = COALESCE($2, name),
       description = COALESCE($3, description),
       type = COALESCE($4, type),
       price_per_night = COALESCE($5, price_per_night),
       capacity = COALESCE($6, capacity),
       size_sqm = COALESCE($7, size_sqm),
       amenities = COALESCE($8, amenities),
       image_url = COALESCE($9, image_url),
       status = COALESCE($10, status),
       notes = COALESCE($11, notes),
       updated_at = CURRENT_TIMESTAMP
     WHERE id = $12
     RETURNING *`,
    [
      cleanRoomNumber,
      cleanName,
      description,
      cleanType,
      cleanPrice,
      cleanCapacity,
      cleanSize,
      amenities,
      cleanImage,
      status,
      notes,
      id,
    ]
  );

  return result.rows[0];
};

/**
 * Update room status only (safe deactivation preferred over destructive delete).
 */
const updateRoomStatus = async (id, status) => {
  await getRoomById(id, { includeInternal: true });
  await assertSafeRoomDeactivation(id, status);

  const result = await pool.query(
    'UPDATE rooms SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
    [status, id]
  );

  return result.rows[0];
};

/**
 * Check room availability for a specific date range (strictly PII-free).
 */
const checkRoomAvailability = async (roomId, checkIn, checkOut) => {
  const room = await getRoomById(roomId, { includeInternal: true });

  if (room.status !== 'active') {
    return {
      room_id: room.id,
      room_number: room.room_number,
      room_name: room.name,
      check_in: checkIn,
      check_out: checkOut,
      is_available: false,
      reason: `Room status is currently '${room.status}'`,
      conflicting_bookings: [],
    };
  }

  const result = await pool.query(
    `SELECT check_in, check_out
     FROM bookings
     WHERE room_id = $1
       AND status NOT IN ('cancelled')
       AND check_in < $3
       AND check_out > $2`,
    [roomId, checkIn, checkOut]
  );

  const conflictingBookings = result.rows.map((row) => ({
    check_in: row.check_in,
    check_out: row.check_out,
  }));

  return {
    room_id: room.id,
    room_number: room.room_number,
    room_name: room.name,
    capacity: room.capacity,
    price_per_night: room.price_per_night,
    check_in: checkIn,
    check_out: checkOut,
    is_available: conflictingBookings.length === 0,
    ...(conflictingBookings.length > 0
      ? { reason: 'Room is already reserved for part or all of the selected dates.' }
      : {}),
    conflicting_bookings: conflictingBookings,
  };
};

/**
 * Get room statistics overview for dashboard.
 */
const getRoomStats = async () => {
  if (!pool.isMemoryMode()) {
    const res = await pool.query(`
      SELECT
        COUNT(*)::int AS total_rooms,
        COUNT(*) FILTER (WHERE status = 'active')::int AS active_rooms,
        COUNT(*) FILTER (WHERE status = 'maintenance')::int AS maintenance_rooms,
        COUNT(*) FILTER (WHERE status = 'inactive')::int AS inactive_rooms
      FROM rooms
    `);
    const row = res.rows[0] || {};
    return {
      total_rooms: Number(row.total_rooms || 0),
      active_rooms: Number(row.active_rooms || 0),
      maintenance_rooms: Number(row.maintenance_rooms || 0),
      inactive_rooms: Number(row.inactive_rooms || 0),
    };
  }

  const totalResult = await pool.query('SELECT COUNT(*) AS total FROM rooms');
  const activeResult = await pool.query("SELECT COUNT(*) AS count FROM rooms WHERE status = 'active'");
  const maintenanceResult = await pool.query("SELECT COUNT(*) AS count FROM rooms WHERE status = 'maintenance'");
  const inactiveResult = await pool.query("SELECT COUNT(*) AS count FROM rooms WHERE status = 'inactive'");

  return {
    total_rooms: parseInt(totalResult.rows[0]?.total || 0, 10),
    active_rooms: parseInt(activeResult.rows[0]?.count || 0, 10),
    maintenance_rooms: parseInt(maintenanceResult.rows[0]?.count || 0, 10),
    inactive_rooms: parseInt(inactiveResult.rows[0]?.count || 0, 10),
  };
};

/**
 * Check availability across all active rooms for a date range.
 */
const checkAllRoomsAvailability = async (checkIn, checkOut, { includeInternal = false } = {}) => {
  if (!checkIn || !checkOut) {
    throw new AppError('checkIn and checkOut query parameters are required.', 400);
  }

  if (!isValidDateString(checkIn) || !isValidDateString(checkOut)) {
    throw new AppError('Invalid date format for checkIn or checkOut. Expected YYYY-MM-DD.', 400);
  }

  if (checkOut.trim() <= checkIn.trim()) {
    throw new AppError('checkOut must be after checkIn.', 400);
  }

  const roomsResult = await pool.query("SELECT * FROM rooms WHERE status = 'active' ORDER BY room_number ASC");

  const conflictsResult = await pool.query(
    `SELECT DISTINCT room_id
     FROM bookings
     WHERE status NOT IN ('cancelled')
       AND check_in < $2
       AND check_out > $1`,
    [checkIn, checkOut]
  );

  const occupiedRoomIds = new Set(conflictsResult.rows.map((r) => r.room_id));

  const rooms = roomsResult.rows.map((room) => ({
    ...(includeInternal ? room : sanitizeRoomForPublic(room)),
    is_available: !occupiedRoomIds.has(room.id),
  }));

  return {
    check_in: checkIn,
    check_out: checkOut,
    total_rooms: rooms.length,
    available_count: rooms.filter((r) => r.is_available).length,
    rooms,
  };
};

module.exports = {
  getAllRooms,
  getRoomById,
  createRoom,
  updateRoom,
  updateRoomStatus,
  checkRoomAvailability,
  getRoomStats,
  checkAllRoomsAvailability,
};
