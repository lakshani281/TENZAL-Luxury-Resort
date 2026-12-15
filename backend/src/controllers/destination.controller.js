
const DestinationModel = require('../models/destination.model');

/**
 * Get all destinations with optional category and search filters.
 * GET /api/destinations
 */
async function getDestinations(req, res, next) {
  try {
    const { categoryId, search } = req.query;

    const destinations = await DestinationModel.findAll({
      categoryId: categoryId ? Number(categoryId) : undefined,
      search,
    });

    res.status(200).json({
      success: true,
      count: destinations.length,
      data: destinations,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get a single destination by ID.
 * GET /api/destinations/:id
 */
async function getDestinationById(req, res, next) {
  try {
    const destinationId = Number(req.params.id);

    if (!Number.isInteger(destinationId) || destinationId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid destination ID.',
      });
    }

    const destination = await DestinationModel.findById(destinationId);

    if (!destination) {
      return res.status(404).json({
        success: false,
        message: 'Destination not found.',
      });
    }

    res.status(200).json({
      success: true,
      data: destination,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get all destination categories.
 * GET /api/destinations/categories
 */
async function getDestinationCategories(req, res, next) {
  try {
    const categories = await DestinationModel.findAllCategories();

    res.status(200).json({
      success: true,
      count: categories.length,
      data: categories,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getDestinations,
  getDestinationById,
  getDestinationCategories,
};
