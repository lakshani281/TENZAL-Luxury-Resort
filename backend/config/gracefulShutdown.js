/**
 * Shared Graceful Shutdown Handler for TENZAL Luxury Resort
 *
 * Ensures HTTP server stops accepting new connections, allows active requests
 * to finish, and closes the shared PostgreSQL pool exactly once.
 */

function registerGracefulShutdown(server, db, options = {}) {
  const timeoutMs = options.timeoutMs || 10000;
  const exitFn = options.exit || ((code) => process.exit(code));
  let isShuttingDown = false;

  const shutdown = (signal) => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;
    console.log(`[Server] Received ${signal}. Closing HTTP server and database pool...`);

    const forceTimer = setTimeout(() => {
      console.error('[Server] Graceful shutdown timed out. Forcing exit.');
      exitFn(1);
    }, timeoutMs);

    if (typeof forceTimer.unref === 'function') {
      forceTimer.unref();
    }

    if (typeof server.closeIdleConnections === 'function') {
      server.closeIdleConnections();
    }

    server.close(async (serverErr) => {
      if (serverErr) {
        console.error('[Server] Error closing HTTP server:', serverErr.message);
      }
      try {
        await db.end();
        console.log('[Server] Shutdown complete.');
        clearTimeout(forceTimer);
        exitFn(serverErr ? 1 : 0);
      } catch (dbErr) {
        console.error('[Server] Error closing database pool:', dbErr.message);
        clearTimeout(forceTimer);
        exitFn(1);
      }
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  return shutdown;
}

module.exports = { registerGracefulShutdown };
