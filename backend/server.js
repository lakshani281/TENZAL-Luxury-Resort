require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const db = require('./config/db');
const { isProductionHardened } = require('./config/envConfig');
const { buildCorsOptions } = require('./config/corsConfig');
const { helmetOptions } = require('./config/helmetConfig');
const { resolveTrustProxy } = require('./config/trustProxyConfig');
const { registerGracefulShutdown } = require('./config/gracefulShutdown');
const { errorHandler } = require('./middleware/errorHandler');
const { optionalAuthenticate } = require('./middleware/auth');
const roomRoutes = require('./routes/roomRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const aboutRoutes = require('./routes/aboutRoutes');
const foodRoutes = require('./src/routes/food.routes');
const destinationRoutes = require('./src/routes/destination.routes');
const planRoutes = require('./routes/planRoutes');

const app = express();
const PORT = process.env.PORT || 5000;
const corsOptions = buildCorsOptions();

// --------------- Middleware ---------------

app.set('trust proxy', resolveTrustProxy());
app.disable('x-powered-by');
app.use(helmet(helmetOptions));
app.use(cors(corsOptions));

// Body parsers with explicit payload size limits
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// --------------- Health Routes ---------------

// Health check (verifies actual database connectivity)
app.get('/api/health', async (_req, res) => {
  try {
    const health = await db.checkHealth();
    res.json({
      success: true,
      message: 'TENZAL Luxury Resort API is running',
      database: health.mode === 'memory' ? 'memory' : 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({
      success: false,
      message: 'TENZAL Luxury Resort API database check failed',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    });
  }
});

// Database health check (restricts detailed driver/db_time telemetry in hardened environments to admin)
app.get('/api/db-health', optionalAuthenticate, async (req, res) => {
  const hardened = isProductionHardened(process.env);
  const isAdmin = String(req.user?.role || '').toLowerCase() === 'admin';

  try {
    const health = await db.checkHealth();
    if (hardened && !isAdmin) {
      return res.status(200).json({
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString(),
      });
    }

    res.status(200).json({
      status: 'ok',
      database: health.mode === 'memory' ? 'memory' : 'connected',
      driver: health.driver,
      ...(health.db_time ? { db_time: health.db_time } : {}),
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

// --------------- API Routes ---------------

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/about', aboutRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/food', foodRoutes);
app.use('/api/destinations', destinationRoutes);
app.use('/api/plans', planRoutes);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found.',
  });
});

// Global error handler (must be last)
app.use(errorHandler);

// --------------- Start Server ---------------

async function startServer() {
  try {
    await db.initialize();
    const server = app.listen(PORT, () => {
      console.log(`TENZAL Luxury Resort API running on port ${PORT}`);
    });
    const shutdown = registerGracefulShutdown(server, db);

    process.on('unhandledRejection', (reason) => {
      console.error('[Server] Unhandled Promise Rejection:', reason instanceof Error ? reason.message : 'Unknown rejection');
    });
    process.on('uncaughtException', (err) => {
      console.error('[Server] Uncaught Exception:', err.message);
      shutdown('uncaughtException');
    });

    return server;
  } catch (error) {
    console.error('[Server] Startup failed:', error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;
module.exports.startServer = startServer;
