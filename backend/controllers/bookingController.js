const bookingService = require('../services/bookingService');
const {
  parsePositiveIntId,
  parsePagination,
  extractQueryString,
} = require('../validators/commonValidator');
const { VALID_STATUSES } = require('../validators/bookingValidator');

/**
 * GET /api/bookings
 * List all bookings with optional filtering and pagination (Admin/Staff).
 */
const getAllBookings = async (req, res, next) => {
  try {
    const search = extractQueryString(req.query.search, 'search');
    const status = extractQueryString(req.query.status, 'status', { maxLength: 30 });
    const pagination = parsePagination(req.query.page ?? '1', req.query.limit ?? '20');
    const result = await bookingService.getAllBookings({
      search,
      status,
      page: pagination.page,
      limit: pagination.limit,
    });

    res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/bookings/my-bookings
 * List authenticated user's own reservations with pagination and optional status filter.
 */
const getMyBookings = async (req, res, next) => {
  try {
    const status = extractQueryString(req.query.status, 'status', { maxLength: 30 });
    if (status && status !== 'all' && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status filter. Allowed values: ${VALID_STATUSES.join(', ')}.`,
      });
    }

    const pagination = parsePagination(req.query.page ?? '1', req.query.limit ?? '20');
    const result = await bookingService.getMyBookings(req.user.id, {
      status,
      page: pagination.page,
      limit: pagination.limit,
    });

    res.json({
      success: true,
      count: result.bookings.length,
      bookings: result.bookings,
      data: result.bookings,
      pagination: result.pagination,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/bookings/stats/overview
 */
const getBookingStats = async (_req, res, next) => {
  try {
    const stats = await bookingService.getBookingStats();

    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/bookings/:id
 * Admin and staff have unrestricted access.
 * Guests may ONLY access bookings authoritatively bound to their verified user_id
 * (walk-in bookings with user_id = NULL are never accessible by unverified email match).
 */
const getBookingById = async (req, res, next) => {
  try {
    const bookingId = parsePositiveIntId(req.params.id, 'booking ID');
    const booking = await bookingService.getBookingById(bookingId);
    const userRole = (req.user?.role || '').toLowerCase();

    if (!['admin', 'staff'].includes(userRole)) {
      const hasLinkedUser = booking.user_id !== undefined && booking.user_id !== null;
      const isOwner = hasLinkedUser && Number(booking.user_id) === Number(req.user?.id);

      if (!isOwner) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. You do not have permission to view this booking.',
        });
      }
    }

    res.json({
      success: true,
      data: booking,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/bookings
 * Fail-closed role handling: any non-(admin|staff) caller is strictly bound
 * to their verified JWT user_id & email and forced to 'pending' status.
 */
const createBooking = async (req, res, next) => {
  try {
    const userRole = (req.user?.role || '').toLowerCase();
    const isPrivileged = ['admin', 'staff'].includes(userRole);
    let payload = { ...req.body };

    if (!isPrivileged) {
      payload = {
        ...payload,
        user_id: req.user.id,
        guest_email: req.user.email,
        status: 'pending',
      };
    }

    const booking = await bookingService.createBooking(payload, { actorRole: userRole });

    res.status(201).json({
      success: true,
      message: 'Booking created successfully.',
      data: booking,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/bookings/:id
 */
const updateBooking = async (req, res, next) => {
  try {
    const bookingId = parsePositiveIntId(req.params.id, 'booking ID');
    const booking = await bookingService.updateBooking(bookingId, req.body);

    res.json({
      success: true,
      message: 'Booking updated successfully.',
      data: booking,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/bookings/:id/status
 */
const updateBookingStatus = async (req, res, next) => {
  try {
    const bookingId = parsePositiveIntId(req.params.id, 'booking ID');
    const booking = await bookingService.updateBookingStatus(bookingId, req.body.status, {
      actorUserId: req.user?.id || null,
      reason: req.body.reason || null,
    });

    res.json({
      success: true,
      message: 'Booking status updated successfully.',
      data: booking,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/bookings/:id/cancel
 * Authenticated guest self-cancellation (enforces ownership & policy) or staff/admin cancellation.
 */
const cancelBooking = async (req, res, next) => {
  try {
    const bookingId = parsePositiveIntId(req.params.id, 'booking ID');
    const booking = await bookingService.cancelBooking(bookingId, {
      actorUserId: req.user.id,
      actorRole: req.user.role,
      reason: req.body?.reason || null,
    });

    res.json({
      success: true,
      message: 'Booking cancelled successfully.',
      data: booking,
    });
  } catch (error) {
    next(error);
  }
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
};
