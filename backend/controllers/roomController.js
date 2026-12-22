const roomService = require('../services/roomService');
const {
  parsePositiveIntId,
  isValidDateString,
  extractQueryString,
} = require('../validators/commonValidator');

function isPrivilegedCaller(req) {
  const role = String(req.user?.role || '').toLowerCase();
  return role === 'admin' || role === 'staff';
}

/**
 * GET /api/rooms
 * List rooms with optional search and status filter.
 */
const getAllRooms = async (req, res, next) => {
  try {
    const search = extractQueryString(req.query.search, 'search');
    const status = extractQueryString(req.query.status, 'status', { maxLength: 30 });
    const includeInternal = isPrivilegedCaller(req);

    const rooms = await roomService.getAllRooms({ search, status, includeInternal });

    res.json({
      success: true,
      count: rooms.length,
      data: rooms,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/rooms/stats/overview
 */
const getRoomStats = async (_req, res, next) => {
  try {
    const stats = await roomService.getRoomStats();

    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/rooms/availability/check
 */
const checkAllRoomsAvailability = async (req, res, next) => {
  try {
    const checkIn = extractQueryString(req.query.checkIn, 'checkIn', { maxLength: 20 });
    const checkOut = extractQueryString(req.query.checkOut, 'checkOut', { maxLength: 20 });
    const includeInternal = isPrivilegedCaller(req);
    const availability = await roomService.checkAllRoomsAvailability(checkIn, checkOut, { includeInternal });

    res.json({
      success: true,
      data: availability,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/rooms/:id
 */
const getRoomById = async (req, res, next) => {
  try {
    const roomId = parsePositiveIntId(req.params.id, 'room ID');
    const room = await roomService.getRoomById(roomId, {
      includeInternal: isPrivilegedCaller(req),
    });

    res.json({
      success: true,
      data: room,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/rooms
 */
const createRoom = async (req, res, next) => {
  try {
    const room = await roomService.createRoom(req.body);

    res.status(201).json({
      success: true,
      message: 'Room created successfully.',
      data: room,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/rooms/:id
 */
const updateRoom = async (req, res, next) => {
  try {
    const roomId = parsePositiveIntId(req.params.id, 'room ID');
    const room = await roomService.updateRoom(roomId, req.body);

    res.json({
      success: true,
      message: 'Room updated successfully.',
      data: room,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/rooms/:id/status
 */
const updateRoomStatus = async (req, res, next) => {
  try {
    const roomId = parsePositiveIntId(req.params.id, 'room ID');
    const room = await roomService.updateRoomStatus(roomId, req.body.status);

    res.json({
      success: true,
      message: 'Room status updated successfully.',
      data: room,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/rooms/:id/availability
 */
const checkRoomAvailability = async (req, res, next) => {
  try {
    const roomId = parsePositiveIntId(req.params.id, 'room ID');
    const checkIn = extractQueryString(req.query.checkIn, 'checkIn', { maxLength: 20 });
    const checkOut = extractQueryString(req.query.checkOut, 'checkOut', { maxLength: 20 });

    if (!checkIn || !checkOut) {
      return res.status(400).json({
        success: false,
        message: 'checkIn and checkOut query parameters are required.',
      });
    }

    if (!isValidDateString(checkIn) || !isValidDateString(checkOut)) {
      return res.status(400).json({
        success: false,
        message: 'checkIn and checkOut must be valid dates in YYYY-MM-DD format.',
      });
    }

    if (checkOut <= checkIn) {
      return res.status(400).json({
        success: false,
        message: 'checkOut must be after checkIn.',
      });
    }

    const availability = await roomService.checkRoomAvailability(
      roomId,
      checkIn,
      checkOut
    );

    res.json({
      success: true,
      data: availability,
    });
  } catch (error) {
    next(error);
  }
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
