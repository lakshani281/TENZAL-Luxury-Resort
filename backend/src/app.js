/**
 * Legacy Standalone Module Entrypoint (Deprecated)
 * Canonical production Express app is backend/server.js (npm start).
 * Retained for backward compatibility with npm run start:food.
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const db = require('../config/db');
const { isProductionHardened } = require('../config/envConfig');
const { buildCorsOptions } = require('../config/corsConfig');
const { helmetOptions } = require('../config/helmetConfig');
const { resolveTrustProxy } = require('../config/trustProxyConfig');
const { errorHandler } = require('../middleware/errorHandler');
const foodRoutes = require('./routes/food.routes');
const destinationRoutes = require('./routes/destination.routes');

const app = express();
const corsOptions = buildCorsOptions();

app.set('trust proxy', resolveTrustProxy());
app.disable('x-powered-by');
app.use(helmet(helmetOptions));
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

app.get('/api/health', async (_req, res) => {
  try {
    const health = await db.checkHealth();
    res.status(200).json({
      success: true,
      status: 'ok',
      service: 'TENZAL Luxury Resort API',
      database: health.mode === 'memory' ? 'memory' : 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({
      success: false,
      status: 'error',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    });
  }
});

app.get('/api/db-health', async (_req, res) => {
  const hardened = isProductionHardened(process.env);
  try {
    const health = await db.checkHealth();
    res.status(200).json({
      status: 'ok',
      database: health.mode === 'memory' ? 'memory' : 'connected',
      ...(!hardened ? { driver: health.driver, ...(health.db_time ? { db_time: health.db_time } : {}) } : {}),
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      message: 'Database health check failed',
      timestamp: new Date().toISOString(),
    });
  }
});

app.use('/api/food', foodRoutes);
app.use('/api/destinations', destinationRoutes);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found.',
  });
});

app.use(errorHandler);

module.exports = app;
