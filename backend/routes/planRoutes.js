const express = require('express');
const router = express.Router();
const planController = require('../controllers/planController');
const { authenticate } = require('../middleware/auth');
const { publicReadLimiter, sensitiveUserLimiter } = require('../middleware/rateLimiter');

// Generate personalized itinerary from live resort destinations & dining menu
router.post('/generate', publicReadLimiter, planController.generatePlan);

// Authenticated guest saved plans
router.get('/', authenticate, sensitiveUserLimiter, planController.getSavedPlans);
router.post('/', authenticate, sensitiveUserLimiter, planController.savePlan);
router.delete('/:id', authenticate, sensitiveUserLimiter, planController.deleteSavedPlan);

module.exports = router;
