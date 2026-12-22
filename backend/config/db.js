/**
 * Unified PostgreSQL Database Configuration for TENZAL Luxury Resort
 *
 * Canonical database module shared across all backend modules:
 * - User Management & Auth (middleware/auth.js, services/authService.js, services/userService.js)
 * - About Us (services/aboutService.js)
 * - Room Booking (services/roomService.js, services/bookingService.js)
 * - Food Ordering (src/controllers/food.controller.js, src/models/*.model.js)
 *
 * Connection Precedence:
 * 1. DATABASE_URL (if non-empty and valid postgresql:// or postgres:// URL)
 * 2. Discrete DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME environment variables
 *
 * Memory Mode:
 * - Never enabled automatically on connection failure.
 * - Never allowed when NODE_ENV=production.
 * - Only activated when DB_USE_MEMORY=true is explicitly set in non-production environments.
 */

const { Pool, types } = require('pg');
const { isProductionHardened } = require('./envConfig');

// Preserve PostgreSQL DATE (OID 1082) columns as canonical 'YYYY-MM-DD' strings
// instead of local-timezone JS Date objects (prevents UTC+ off-by-one date shifts).
const PG_DATE_OID = 1082;
types.setTypeParser(PG_DATE_OID, (value) => value);

function parseTimeout(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  const parsed = Number.parseInt(String(value).trim(), 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error('Invalid DB_CONNECT_TIMEOUT_MS configuration. Expected a positive integer.');
  }
  return parsed;
}

function parsePort(value, fallback = 5432) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  const parsed = Number.parseInt(String(value).trim(), 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error('Invalid DB_PORT configuration. Expected an integer between 1 and 65535.');
  }
  return parsed;
}

function hasSslModeInUrl(databaseUrl) {
  try {
    const parsed = new URL(databaseUrl);
    const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
    return ['require', 'verify-ca', 'verify-full'].includes(sslMode);
  } catch {
    return false;
  }
}

/**
 * Resolve SSL configuration for pg.Pool without blindly disabling certificate verification.
 *
 * - DB_SSL=false disables SSL explicitly (including in production if internal network).
 * - DB_SSL=true enables SSL.
 * - NODE_ENV=production enables SSL by default unless DB_SSL=false.
 * - When SSL is enabled, rejectUnauthorized defaults to true; set
 *   DB_SSL_REJECT_UNAUTHORIZED=false only when a provider requires self-signed certs.
 */
function resolveSslConfig(env = process.env) {
  const dbSsl = (env.DB_SSL || '').trim().toLowerCase();
  if (dbSsl === 'false') {
    return false;
  }

  const isProduction = isProductionHardened(env);
  const databaseUrl = (env.DATABASE_URL || '').trim();
  const urlRequiresSsl = databaseUrl ? hasSslModeInUrl(databaseUrl) : false;
  const sslEnabled = dbSsl === 'true' || isProduction || urlRequiresSsl;

  if (!sslEnabled) {
    return false;
  }

  const rejectUnauthorized =
    (env.DB_SSL_REJECT_UNAUTHORIZED || '').trim().toLowerCase() !== 'false';

  const sslConfig = { rejectUnauthorized };
  if (env.DB_SSL_CA && env.DB_SSL_CA.trim() !== '') {
    sslConfig.ca = env.DB_SSL_CA;
  }

  return sslConfig;
}

/**
 * Validate and build database configuration from environment variables.
 * Never embeds credentials or connection strings in error messages.
 */
function buildPoolConfig(env = process.env) {
  const isProduction = isProductionHardened(env);
  const wantsMemory = (env.DB_USE_MEMORY || '').trim().toLowerCase() === 'true';

  if (wantsMemory) {
    if (isProduction) {
      throw new Error(
        'DB_USE_MEMORY=true is not permitted when NODE_ENV=production or outside explicit development/test environments. Production requires PostgreSQL.'
      );
    }
    return {
      mode: 'memory',
      source: 'DB_USE_MEMORY',
      poolConfig: null,
    };
  }

  const connectionTimeoutMillis = parseTimeout(env.DB_CONNECT_TIMEOUT_MS, 5000);
  const ssl = resolveSslConfig(env);
  const databaseUrl = (env.DATABASE_URL || '').trim();

  if (databaseUrl !== '') {
    let parsedUrl;
    try {
      parsedUrl = new URL(databaseUrl);
    } catch {
      throw new Error(
        'Invalid DATABASE_URL configuration. Expected format: postgresql://<user>:<password>@<host>:<port>/<database>'
      );
    }

    const validProtocol =
      parsedUrl.protocol === 'postgres:' || parsedUrl.protocol === 'postgresql:';
    const hasHost = Boolean(parsedUrl.hostname);
    const hasDatabase = Boolean(parsedUrl.pathname && parsedUrl.pathname.length > 1);

    if (!validProtocol || !hasHost || !hasDatabase) {
      throw new Error(
        'Invalid DATABASE_URL configuration. Expected postgresql:// URL with host and database name.'
      );
    }

    return {
      mode: 'postgres',
      source: 'DATABASE_URL',
      poolConfig: {
        connectionString: databaseUrl,
        ssl,
        connectionTimeoutMillis,
      },
    };
  }

  const host = (env.DB_HOST || '').trim();
  const user = (env.DB_USER || '').trim();
  const database = (env.DB_NAME || '').trim();
  const port = parsePort(env.DB_PORT, 5432);
  const password = env.DB_PASSWORD !== undefined ? env.DB_PASSWORD : '';

  const allowEmptyPassword =
    (env.DB_ALLOW_EMPTY_PASSWORD || '').trim().toLowerCase() === 'true';

  if (isProduction && (!host || !user || !database)) {
    throw new Error(
      'Missing required PostgreSQL configuration in production. Provide DATABASE_URL or DB_HOST, DB_USER, and DB_NAME.'
    );
  }

  if (isProduction && !allowEmptyPassword && String(password).trim() === '') {
    throw new Error(
      'Missing required DB_PASSWORD in production PostgreSQL configuration. Provide DATABASE_URL or set DB_PASSWORD.'
    );
  }

  return {
    mode: 'postgres',
    source: 'discrete',
    poolConfig: {
      host: host || 'localhost',
      port,
      user: user || 'postgres',
      password,
      database: database || 'tenzal_resort',
      ssl,
      connectionTimeoutMillis,
    },
  };
}

const resolvedConfig = buildPoolConfig(process.env);
const isMemory = resolvedConfig.mode === 'memory';

let pgPool = null;
let memoryFallback = null;
let closePromise = null;

if (isMemory) {
  memoryFallback = require('./memoryFallback');
} else {
  pgPool = new Pool(resolvedConfig.poolConfig);
  pgPool.on('error', (err) => {
    console.error('[Database] Unexpected PostgreSQL pool error:', err.message);
  });
}

const memoryPoolAdapter = isMemory
  ? {
      connect: () => db.connect(),
      query: (text, params = []) => db.query(text, params),
      end: () => db.end(),
      on: () => {},
    }
  : null;

const db = {
  pool: isMemory ? memoryPoolAdapter : pgPool,

  isMemoryMode() {
    return isMemory;
  },

  getSafeConfigSummary() {
    if (isMemory) {
      return {
        mode: 'memory',
        source: resolvedConfig.source,
      };
    }

    const cfg = resolvedConfig.poolConfig;
    return {
      mode: 'postgres',
      source: resolvedConfig.source,
      ssl: cfg.ssl ? { rejectUnauthorized: cfg.ssl.rejectUnauthorized } : false,
      hasConnectionString: Boolean(cfg.connectionString),
      host: cfg.connectionString ? '[REDACTED_URL]' : cfg.host,
      port: cfg.connectionString ? '[REDACTED_URL]' : cfg.port,
      database: cfg.connectionString ? '[REDACTED_URL]' : cfg.database,
    };
  },

  async initialize() {
    if (isMemory) {
      console.log(
        `[Database] Running in explicit non-persistent in-memory mode (DB_USE_MEMORY=true, NODE_ENV=${process.env.NODE_ENV || 'development'}).`
      );
      return { mode: 'memory' };
    }

    try {
      await pgPool.query('SELECT 1');
      console.log(
        `[Database] PostgreSQL connection verified (source: ${resolvedConfig.source}).`
      );
      return { mode: 'postgres', source: resolvedConfig.source };
    } catch (err) {
      throw new Error(
        `PostgreSQL connection check failed (${err.code || err.message}). Verify database availability and configuration.`
      );
    }
  },

  async checkHealth() {
    if (isMemory) {
      return {
        ok: true,
        mode: 'memory',
        driver: 'In-Memory (Non-Persistent)',
      };
    }

    const result = await pgPool.query('SELECT 1 AS connected, NOW() AS db_time');
    return {
      ok: true,
      mode: 'postgres',
      driver: 'PostgreSQL (pg)',
      db_time: result.rows[0].db_time,
    };
  },

  query(text, params = []) {
    if (isMemory) {
      return Promise.resolve(memoryFallback.executeMemoryQuery(text, params));
    }
    return pgPool.query(text, params);
  },

  connect() {
    if (isMemory) {
      return Promise.resolve({
        query: (text, params = []) => {
          if (/^\s*(BEGIN|COMMIT|ROLLBACK)\s*;?\s*$/i.test(text)) {
            return Promise.resolve({ rows: [] });
          }
          return Promise.resolve(memoryFallback.executeMemoryQuery(text, params));
        },
        release: () => {},
      });
    }
    return pgPool.connect();
  },

  end() {
    if (isMemory || !pgPool) {
      return Promise.resolve();
    }
    if (!closePromise) {
      closePromise = pgPool.end();
    }
    return closePromise;
  },

  on(event, handler) {
    if (isMemory || !pgPool) {
      return undefined;
    }
    return pgPool.on(event, handler);
  },

  buildPoolConfig,
  resolveSslConfig,
};

module.exports = db;
