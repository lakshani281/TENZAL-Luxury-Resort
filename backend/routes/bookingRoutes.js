const express = require('express');
const router = express.Router();
const bookingController = require('../controllers/bookingController');
const { authenticate, authorize } = require('../middleware/auth');
const { bookingCreateLimiter } = require('../middleware/rateLimiter');
const {
  validateCreateBooking,
  validateUpdateBooking,
  validateBookingStatusUpdate,
  validateBookingCancel,
} = require('../validators/bookingValidator');

// Static routes MUST come before parameterized routes
router.get('/stats/overview', authenticate, authorize('admin', 'staff'), bookingController.getBookingStats);
router.get('/my-bookings', authenticate, bookingController.getMyBookings);

// Admin & Staff booking management routes
router.get('/', authenticate, authorize('admin', 'staff'), bookingController.getAllBookings);

// Authenticated booking creation (rate-limited; guests bound to own user_id & pending status)
router.post('/', authenticate, bookingCreateLimiter, validateCreateBooking, bookingController.createBooking);

// Parameterized routes
router.get('/:id', authenticate, bookingController.getBookingById);
router.put('/:id', authenticate, authorize('admin', 'staff'), validateUpdateBooking, bookingController.updateBooking);
router.patch('/:id/status', authenticate, authorize('admin', 'staff'), validateBookingStatusUpdate, bookingController.updateBookingStatus);
router.patch('/:id/cancel', authenticate, validateBookingCancel, bookingController.cancelBooking);

module.exports = router;
