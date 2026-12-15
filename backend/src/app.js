
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const db = require('../config/db');
const { buildCorsOptions } = require('../config/corsConfig');
const { helmetOptions } = require('../config/helmetConfig');
const { resolveTrustProxy } = require('../config/trustProxyConfig');
const { errorHandler } = require('../middleware/errorHandler');
const foodRoutes = require('./routes/food.routes');
const destinationRoutes = require('./routes/destination.routes');

const app = express();
const corsOptions = buildCorsOptions();

// Security and request parsing middleware
app.set('trust proxy', resolveTrustProxy());
app.disable('x-powered-by');
app.use(helmet(helmetOptions));
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Server health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'TENZAL Luxury Resort - Food Ordering API',
    module: 'Food Ordering (22CIS0328)',
    timestamp: new Date().toISOString(),
  });
});

// Database health check endpoint
app.get('/api/db-health', async (req, res) => {
  try {
    const health = await db.checkHealth();
    res.status(200).json({
      status: 'ok',
      database: health.mode === 'memory' ? 'memory' : 'connected',
      driver: health.driver,
      ...(health.db_time ? { db_time: health.db_time } : {}),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      message: 'Database health check failed',
      timestamp: new Date().toISOString(),
    });
  }
});

// Food Ordering API routes
app.use('/api/food', foodRoutes);

// Destination Discovery API routes
app.use('/api/destinations', destinationRoutes);

// Global error handler
app.use(errorHandler);

module.exports = app;
