const roomService = require('../services/roomService');
const { parsePositiveIntId, isValidDateString } = require('../validators/commonValidator');

/**
 * GET /api/rooms
 * List all rooms with optional search and status filter.
 */
const getAllRooms = async (req, res, next) => {
  try {
    const { search, status } = req.query;
    const rooms = await roomService.getAllRooms({ search, status });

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
 * Dashboard statistics for rooms.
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
 * Check availability across all rooms for a date range.
 */
const checkAllRoomsAvailability = async (req, res, next) => {
  try {
    const { checkIn, checkOut } = req.query;
    const availability = await roomService.checkAllRoomsAvailability(checkIn, checkOut);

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
 * Get a single room by ID.
 */
const getRoomById = async (req, res, next) => {
  try {
    const roomId = parsePositiveIntId(req.params.id, 'room ID');
    const room = await roomService.getRoomById(roomId);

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
 * Create a new room.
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
 * Update a room.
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
 * Update room status.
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
 * Check room availability for a specific date range.
 */
const checkRoomAvailability = async (req, res, next) => {
  try {
    const roomId = parsePositiveIntId(req.params.id, 'room ID');
    const { checkIn, checkOut } = req.query;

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

    if (new Date(checkOut) <= new Date(checkIn)) {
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
