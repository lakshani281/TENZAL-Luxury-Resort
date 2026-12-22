/**
 * User & Profile Management Routes
 * TENZAL Luxury Resort
 */

const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { authenticate, authorize } = require('../middleware/auth');
const { passwordLimiter, sensitiveUserLimiter } = require('../middleware/rateLimiter');

// All user routes require authentication
router.use(authenticate);

// Current user profile management
router.get('/profile', userController.getProfile);
router.put('/profile', sensitiveUserLimiter, userController.updateProfile);
router.put('/change-password', passwordLimiter, userController.changePassword);

// Roles lookup (Admin only to avoid unnecessary role-table disclosure to guests)
router.get('/roles', authorize('admin'), userController.getRoles);

// Admin-only user management routes
router.get('/', authorize('admin'), sensitiveUserLimiter, userController.getAllUsers);
router.post('/', authorize('admin'), sensitiveUserLimiter, userController.createUser);
router.get('/:id', authorize('admin'), sensitiveUserLimiter, userController.getUserById);
router.put('/:id', authorize('admin'), sensitiveUserLimiter, userController.updateUser);
router.patch('/:id/role', authorize('admin'), sensitiveUserLimiter, userController.updateUserRole);
router.patch('/:id/status', authorize('admin'), sensitiveUserLimiter, userController.updateUserStatus);
router.delete('/:id', authorize('admin'), sensitiveUserLimiter, userController.deleteUser);

module.exports = router;
