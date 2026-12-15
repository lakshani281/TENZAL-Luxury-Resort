/**
 * Automated Verification Suite for Task 3: Unified Database Configuration
 *
 * Tests configuration precedence, SSL resolution, production fail-fast safety,
 * explicit memory mode gating, single shared pool delegation, health endpoints,
 * and idempotent graceful shutdown.
 *
 * Uses isolated config evaluation, mocked/ephemeral servers, and child-process
 * startup checks (no live PostgreSQL server required).
 */

const assert = require('assert');
const http = require('http');
const { spawnSync } = require('child_process');
const path = require('path');

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name} - ${err.message}`);
    failed++;
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name} - ${err.message}`);
    failed++;
  }
}

function httpGet(port, reqPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: reqPath }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(body) });
        } catch {
          resolve({ status: res.statusCode, body });
        }
      });
    });
    req.on('error', reject);
  });
}

async function run() {
  console.log('====================================================');
  console.log(' TENZAL Luxury Resort - DB Unification Test Suite');
  console.log('====================================================');

  // Ensure canonical module can be loaded in memory mode for unit/integration checks
  process.env.DB_USE_MEMORY = 'true';
  process.env.NODE_ENV = 'development';
  const db = require('../config/db');
  const legacyDb = require('../src/config/db');
  const { buildPoolConfig, resolveSslConfig } = db;
  const { registerGracefulShutdown } = require('../config/gracefulShutdown');

  console.log('\n--- 1. Configuration Scenarios (A-G) ---');

  check('Scenario A: DATABASE_URL configured', () => {
    const cfg = buildPoolConfig({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://user:secret@db.example.com:5432/tenzal',
    });
    assert.strictEqual(cfg.mode, 'postgres');
    assert.strictEqual(cfg.source, 'DATABASE_URL');
    assert.strictEqual(
      cfg.poolConfig.connectionString,
      'postgresql://user:secret@db.example.com:5432/tenzal'
    );
  });

  check('Scenario B: Discrete DB variables configured', () => {
    const cfg = buildPoolConfig({
      NODE_ENV: 'development',
      DB_HOST: '127.0.0.1',
      DB_PORT: '5433',
      DB_USER: 'tenzal_app',
      DB_PASSWORD: 'pw',
      DB_NAME: 'tenzal_db',
    });
    assert.strictEqual(cfg.mode, 'postgres');
    assert.strictEqual(cfg.source, 'discrete');
    assert.strictEqual(cfg.poolConfig.host, '127.0.0.1');
    assert.strictEqual(cfg.poolConfig.port, 5433);
    assert.strictEqual(cfg.poolConfig.user, 'tenzal_app');
    assert.strictEqual(cfg.poolConfig.database, 'tenzal_db');
  });

  check('Scenario C: DATABASE_URL takes precedence over discrete variables', () => {
    const cfg = buildPoolConfig({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://user:secret@primary.example.com:5432/tenzal',
      DB_HOST: 'localhost',
      DB_PORT: '5432',
      DB_USER: 'postgres',
      DB_NAME: 'other_db',
    });
    assert.strictEqual(cfg.source, 'DATABASE_URL');
    assert.ok(cfg.poolConfig.connectionString.includes('primary.example.com'));
    assert.strictEqual(cfg.poolConfig.host, undefined);
  });

  check('Scenario D: Missing DB configuration in production throws safe error', () => {
    assert.throws(
      () => buildPoolConfig({ NODE_ENV: 'production' }),
      /Missing required PostgreSQL configuration in production/
    );
  });

  check('Scenario D2: Invalid DATABASE_URL error never leaks the secret URL', () => {
    let caught;
    try {
      buildPoolConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'not-a-valid-url-supersecretpassword123',
      });
    } catch (err) {
      caught = err;
    }
    assert.ok(caught, 'Expected error for invalid DATABASE_URL');
    assert.ok(!caught.message.includes('supersecretpassword123'));
  });

  check('Scenario D3: server.js exits non-zero in production when DB config missing', () => {
    const result = spawnSync(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..'),
      env: { PATH: process.env.PATH, NODE_ENV: 'production' },
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.notStrictEqual(result.status, 0);
    assert.ok(
      (result.stderr + result.stdout).includes('Missing required PostgreSQL configuration'),
      `Unexpected output: ${result.stderr}`
    );
  });

  check('Scenario E: PostgreSQL unavailable in production fails fast (no memory fallback)', () => {
    const result = spawnSync(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..'),
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        JWT_SECRET: 'test-production-jwt-secret-1234567890',
        CORS_ORIGIN: 'https://admin.tenzal.com',
        DB_HOST: '127.0.0.1',
        DB_PORT: '1',
        DB_USER: 'postgres',
        DB_PASSWORD: 'pw',
        DB_NAME: 'tenzal_resort',
        DB_SSL: 'false',
        DB_CONNECT_TIMEOUT_MS: '500',
      },
      encoding: 'utf8',
      timeout: 8000,
    });
    assert.notStrictEqual(result.status, 0);
    const combined = result.stderr + result.stdout;
    assert.ok(!combined.includes('Local Memory DB'), 'Must NEVER fall back to memory in production');
    assert.ok(combined.includes('Startup failed'), `Expected startup failure, got: ${combined}`);
  });

  check('Scenario F1: Explicit DB_USE_MEMORY=true works in development', () => {
    const cfg = buildPoolConfig({ NODE_ENV: 'development', DB_USE_MEMORY: 'true' });
    assert.strictEqual(cfg.mode, 'memory');
  });

  check('Scenario F2: DB_USE_MEMORY=true is strictly rejected in production', () => {
    assert.throws(
      () => buildPoolConfig({ NODE_ENV: 'production', DB_USE_MEMORY: 'true' }),
      /not permitted when NODE_ENV=production/
    );
  });

  check('Scenario G1: DB_SSL=true enables SSL with rejectUnauthorized=true by default', () => {
    const ssl = resolveSslConfig({ NODE_ENV: 'development', DB_SSL: 'true' });
    assert.deepStrictEqual(ssl, { rejectUnauthorized: true });
  });

  check('Scenario G2: DB_SSL_REJECT_UNAUTHORIZED=false is configurable when required', () => {
    const ssl = resolveSslConfig({
      NODE_ENV: 'production',
      DB_SSL: 'true',
      DB_SSL_REJECT_UNAUTHORIZED: 'false',
    });
    assert.deepStrictEqual(ssl, { rejectUnauthorized: false });
  });

  check('Scenario G3: DB_SSL=false disables SSL even in production', () => {
    const ssl = resolveSslConfig({ NODE_ENV: 'production', DB_SSL: 'false' });
    assert.strictEqual(ssl, false);
  });

  check('Scenario G4: Development defaults to SSL disabled when DB_SSL unset', () => {
    const ssl = resolveSslConfig({ NODE_ENV: 'development' });
    assert.strictEqual(ssl, false);
  });

  console.log('\n--- 2. Shared Pool & Compatibility Wrapper ---');

  check('Legacy src/config/db.js delegates to the exact same shared pool', () => {
    assert.strictEqual(legacyDb.pool, db.pool);
  });

  check('getSafeConfigSummary never exposes passwords or connection strings', () => {
    const summary = JSON.stringify(db.getSafeConfigSummary());
    assert.ok(!summary.includes('password'));
    assert.ok(!summary.includes('postgres://'));
  });

  console.log('\n--- 3. Health Endpoints ---');

  const app = require('../server');
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  await checkAsync('GET /api/health returns 200 and database status in memory mode', async () => {
    const res = await httpGet(port, '/api/health');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.database, 'memory');
  });

  await checkAsync('GET /api/db-health returns 200 and driver info', async () => {
    const res = await httpGet(port, '/api/db-health');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.status, 'ok');
    assert.strictEqual(res.body.database, 'memory');
  });

  await checkAsync('GET /api/health returns 503 when DB check fails without leaking secrets', async () => {
    const origCheck = db.checkHealth;
    db.checkHealth = async () => {
      throw new Error('ECONNREFUSED postgres://secret:pass@internal-host:5432/db');
    };
    try {
      const res = await httpGet(port, '/api/health');
      assert.strictEqual(res.status, 503);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.database, 'disconnected');
      const raw = JSON.stringify(res.body);
      assert.ok(!raw.includes('secret') && !raw.includes('internal-host'));
    } finally {
      db.checkHealth = origCheck;
    }
  });

  await new Promise((resolve) => server.close(resolve));

  console.log('\n--- 4. Graceful Shutdown ---');

  await checkAsync('Graceful shutdown closes HTTP server and DB pool exactly once on repeated signals', async () => {
    let serverCloseCalls = 0;
    let dbEndCalls = 0;
    const exitCodes = [];

    const mockServer = {
      close(cb) {
        serverCloseCalls++;
        setTimeout(() => cb(), 10);
      },
    };
    const mockDb = {
      async end() {
        dbEndCalls++;
      },
    };

    const triggerShutdown = registerGracefulShutdown(mockServer, mockDb, {
      exit: (code) => exitCodes.push(code),
      timeoutMs: 2000,
    });

    triggerShutdown('SIGTERM');
    triggerShutdown('SIGINT');
    triggerShutdown('SIGTERM');

    await new Promise((r) => setTimeout(r, 50));

    assert.strictEqual(serverCloseCalls, 1, 'server.close should be called once');
    assert.strictEqual(dbEndCalls, 1, 'db.end should be called once');
    assert.deepStrictEqual(exitCodes, [0]);
  });

  console.log('\n====================================================');
  console.log(` SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('====================================================');

  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal error in verifyDbUnification:', err);
  process.exit(1);
});
