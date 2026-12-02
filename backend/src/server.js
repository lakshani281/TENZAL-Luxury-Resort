const dotenv = require('dotenv');
dotenv.config();

const app = require('./app');
const db = require('../config/db');
const { registerGracefulShutdown } = require('../config/gracefulShutdown');

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await db.initialize();
    const server = app.listen(PORT, () => {
      console.log(`TENZAL Luxury Resort Backend API running on port ${PORT}`);
      console.log(`Health check: http://localhost:${PORT}/api/health`);
    });
    registerGracefulShutdown(server, db);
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
