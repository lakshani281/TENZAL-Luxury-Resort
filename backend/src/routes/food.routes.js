const express = require('express');
const router = express.Router();
const foodController = require('../controllers/food.controller');
const { orderTrackingRateLimiter, orderCreationRateLimiter } = require('../../middleware/rateLimiter');
const { authenticate, optionalAuthenticate, authorize } = require('../../middleware/auth');

/**
 * Food Ordering & Menu Administration Module Routes
 * Base mount point: /api/food
 */

// --- Categories (Public Read + Admin CRUD) ---
router.get('/categories', optionalAuthenticate, foodController.getCategories);
router.post('/categories', authenticate, authorize('admin'), foodController.createCategory);
router.put('/categories/:id', authenticate, authorize('admin'), foodController.updateCategory);
router.patch('/categories/:id/status', authenticate, authorize('admin'), foodController.updateCategoryStatus);

// --- Daily Specials ---
router.get('/specials', foodController.getDailySpecials);

// --- Food Items (Public Read + Admin CRUD + Staff Availability Toggle) ---
router.get('/items', optionalAuthenticate, foodController.getFoodItems);
router.post('/items', authenticate, authorize('admin'), foodController.createFoodItem);
router.get('/items/:id', optionalAuthenticate, foodController.getFoodItemById);
router.put('/items/:id', authenticate, authorize('admin'), foodController.updateFoodItem);
router.patch('/items/:id/availability', authenticate, authorize('admin', 'staff'), foodController.updateFoodItemAvailability);
router.patch('/items/:id/special', authenticate, authorize('admin'), foodController.updateFoodItemSpecial);

// --- Authorized Delivery Rooms Lookup ---
router.get('/my-delivery-rooms', authenticate, foodController.getMyDeliveryRooms);

// --- In-Room Dining Orders (Strictly Authenticated & Stay-Authorized) ---
router.post('/orders', orderCreationRateLimiter, authenticate, foodController.createOrder);

// Staff & Admin KPI overview and order listing (MUST precede /orders/:id)
router.get('/orders/stats/overview', authenticate, authorize('staff', 'admin'), foodController.getOrderStats);
router.get('/orders', authenticate, authorize('staff', 'admin'), foodController.getAllOrders);

// Guest order history (MUST precede /orders/:id)
router.get('/orders/my-orders', authenticate, foodController.getMyOrders);

// Public privacy-safe progress tracking (5 non-PII fields only, rate limited)
router.post('/orders/tracking/batch', orderTrackingRateLimiter, foodController.getBatchOrderTracking);
router.get('/orders/code/:order_code', orderTrackingRateLimiter, foodController.getOrderTrackingByCode);

// Staff & Admin status progression
router.patch(
  '/orders/code/:order_code/status',
  authenticate,
  authorize('staff', 'admin'),
  foodController.updateOrderStatus
);

// Single order lookup (Authentication + Ownership/RBAC verified)
router.get('/orders/:id', authenticate, foodController.getOrderById);

module.exports = router;
