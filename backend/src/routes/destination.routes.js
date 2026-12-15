
const express = require('express');
const router = express.Router();
const destinationController = require('../controllers/destination.controller');

/**
 * Destination Discovery Module Routes
 * Base mount point: /api/destinations
 */

// 1. GET /api/destinations - List destinations with optional filters and search
router.get('/', destinationController.getDestinations);

// 2. GET /api/destinations/categories - List destination categories
// Register before /:id to prevent route matching conflicts.
router.get('/categories', destinationController.getDestinationCategories);

// 3. GET /api/destinations/:id - Get a single destination by ID
router.get('/:id', destinationController.getDestinationById);

module.exports = router;
