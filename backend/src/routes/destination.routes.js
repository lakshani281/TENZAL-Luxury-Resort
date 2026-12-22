const express = require('express');
const router = express.Router();
const destinationController = require('../controllers/destination.controller');
const { authenticate, optionalAuthenticate, authorize } = require('../../middleware/auth');
const { publicReadLimiter } = require('../../middleware/rateLimiter');

/**
 * Destination Discovery Module Routes
 * Base mount point: /api/destinations
 */

// Static routes BEFORE /:id
router.get('/categories', publicReadLimiter, destinationController.getDestinationCategories);
router.post('/categories', authenticate, authorize('admin'), destinationController.createDestinationCategory);

// List & create destinations
router.get('/', publicReadLimiter, optionalAuthenticate, destinationController.getDestinations);
router.post('/', authenticate, authorize('admin', 'staff'), destinationController.createDestination);

// Parameterized routes
router.get('/:id', publicReadLimiter, optionalAuthenticate, destinationController.getDestinationById);
router.put('/:id', authenticate, authorize('admin', 'staff'), destinationController.updateDestination);
router.patch('/:id/status', authenticate, authorize('admin', 'staff'), destinationController.updateDestinationStatus);

module.exports = router;
