/**
 * Authentication & Account Recovery Routes
 * TENZAL Luxury Resort
 */

const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { authenticate, optionalAuthenticate } = require('../middleware/auth');
const {
  authLimiter,
  passwordLimiter,
  refreshLimiter,
} = require('../middleware/rateLimiter');

// Public authentication routes (rate limited)
router.post('/register', authLimiter, authController.register);
router.post('/login', authLimiter, authController.login);
router.post('/logout', authLimiter, authController.logout);

// Password recovery & email verification routes (rate limited)
router.post('/forgot-password', passwordLimiter, authController.forgotPassword);
router.post('/reset-password', passwordLimiter, authController.resetPassword);
router.post('/verify-email', passwordLimiter, authController.verifyEmail);
router.post('/resend-verification', authenticate, passwordLimiter, authController.resendVerification);

// Session refresh (supports rotating body.refresh_token OR authenticated Bearer refresh)
router.post('/refresh', refreshLimiter, optionalAuthenticate, authController.refresh);

// Protected authentication routes
router.get('/me', authenticate, authController.getMe);
router.put('/change-password', authenticate, passwordLimiter, authController.changePassword);

module.exports = router;
