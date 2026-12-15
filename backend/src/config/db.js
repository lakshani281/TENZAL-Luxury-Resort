/**
 * Legacy Food Ordering Database Compatibility Wrapper
 *
 * Delegates all database operations to the canonical shared configuration
 * at backend/config/db.js. Does not create a separate PostgreSQL pool.
 */

const db = require('../../config/db');

module.exports = {
  get pool() {
    return db.pool;
  },
  query: (...args) => db.query(...args),
  connect: (...args) => db.connect(...args),
  end: (...args) => db.end(...args),
  on: (...args) => db.on(...args),
  initialize: (...args) => db.initialize(...args),
  checkHealth: (...args) => db.checkHealth(...args),
  isMemoryMode: (...args) => db.isMemoryMode(...args),
};
