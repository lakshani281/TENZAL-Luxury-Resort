/**
 * Automated Security Hardening Verification Suite (Task 4)
 *
 * Verifies:
 * 1. JWT secret enforcement & token validation
 * 2. Helmet security headers & X-Powered-By removal
 * 3. Environment-based CORS policy & preflight handling
 * 4. Room availability PII protection (no guest_name, guest_email, reference)
 * 5. Public About content protection (no draft leakage)
 * 6. Input, route ID, pagination, and PUT /api/users/:id validation
 * 7. Production error sanitization & RBAC checks
 */

if (process.env.NODE_ENV !== 'production') {
  process.env.DB_USE_MEMORY = process.env.DB_USE_MEMORY || 'true';
}

const assert = require('assert');
const http = require('http');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { resolveJwtSecret, JWT_SECRET } = require('../middleware/auth');
const { buildCorsOptions } = require('../config/corsConfig');
const { errorHandler } = require('../middleware/errorHandler');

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

function httpRequest(port, method, reqPath, { headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method,
        headers: {
          ...headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          let parsed = raw;
          try {
            parsed = JSON.parse(raw);
          } catch {
            // keep raw string
          }
          resolve({ status: res.statusCode, headers: res.headers, body: parsed, raw });
        });
      }
    );
    req.on('error', reject);
    if (body !== null) {
      const payload = typeof body === 'string' ? body : JSON.stringify(body);
      if (!headers['Content-Type'] && !headers['content-type']) {
        req.setHeader('Content-Type', 'application/json');
      }
      req.write(payload);
    }
    req.end();
  });
}

async function run() {
  console.log('====================================================');
  console.log(' TENZAL Luxury Resort - Security Hardening Suite');
  console.log('====================================================');

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  try {
    // Obtain real tokens from seeded memory users
    const adminLogin = await httpRequest(port, 'POST', '/api/auth/login', {
      body: { email: 'admin@tenzal.com', password: 'Password123!' },
    });
    const guestLogin = await httpRequest(port, 'POST', '/api/auth/login', {
      body: { email: 'amelia@example.com', password: 'Password123!' },
    });
    const adminToken = adminLogin.body?.data?.token;
    const guestToken = guestLogin.body?.data?.token;
    assert.ok(adminToken, 'Admin login token required for security tests');
    assert.ok(guestToken, 'Guest login token required for security tests');

    console.log('\n--- 1. JWT Security Hardening ---');

    check('Missing JWT_SECRET in production throws error', () => {
      assert.throws(
        () => resolveJwtSecret({ NODE_ENV: 'production' }),
        /Missing required JWT_SECRET configuration in production/
      );
    });

    check('Non-production JWT secret never uses old hardcoded literal', () => {
      const s1 = resolveJwtSecret({ NODE_ENV: 'development' });
      const s2 = resolveJwtSecret({ NODE_ENV: 'development' });
      assert.notStrictEqual(s1, 'tenzal_luxury_resort_super_secret_jwt_key_2026_secure');
      assert.notStrictEqual(s1, s2);
    });

    await checkAsync('Valid JWT succeeds on GET /api/auth/me', async () => {
      const res = await httpRequest(port, 'GET', '/api/auth/me', {
        headers: { Authorization: `Bearer ${guestToken}` },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
    });

    await checkAsync('Missing Authorization header returns 401', async () => {
      const res = await httpRequest(port, 'GET', '/api/auth/me');
      assert.strictEqual(res.status, 401);
    });

    await checkAsync('Malformed Authorization header returns 401', async () => {
      const res = await httpRequest(port, 'GET', '/api/auth/me', {
        headers: { Authorization: 'Basic abc123' },
      });
      assert.strictEqual(res.status, 401);
    });

    await checkAsync('Invalid JWT signature returns 401 TOKEN_INVALID', async () => {
      const badToken = jwt.sign({ id: 4, role: 'guest' }, 'wrong-secret', { expiresIn: '1h' });
      const res = await httpRequest(port, 'GET', '/api/auth/me', {
        headers: { Authorization: `Bearer ${badToken}` },
      });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.code, 'TOKEN_INVALID');
    });

    await checkAsync('Expired JWT returns 401 TOKEN_EXPIRED', async () => {
      const expiredToken = jwt.sign({ id: 4, role: 'guest' }, JWT_SECRET, { expiresIn: '-10s' });
      const res = await httpRequest(port, 'GET', '/api/auth/me', {
        headers: { Authorization: `Bearer ${expiredToken}` },
      });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.code, 'TOKEN_EXPIRED');
    });

    console.log('\n--- 2. Helmet Security Headers ---');

    await checkAsync('Helmet headers present and X-Powered-By removed', async () => {
      const res = await httpRequest(port, 'GET', '/api/health');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['x-powered-by'], undefined);
      assert.strictEqual(res.headers['x-content-type-options'], 'nosniff');
      assert.ok(res.headers['content-security-policy'], 'Expected CSP header');
      assert.strictEqual(res.headers['cross-origin-resource-policy'], 'cross-origin');
    });

    console.log('\n--- 3. CORS Configuration ---');

    check('Production CORS rejects missing CORS_ORIGIN and wildcard *', () => {
      assert.throws(
        () => buildCorsOptions({ NODE_ENV: 'production' }),
        /Missing required CORS_ORIGIN/
      );
      assert.throws(
        () => buildCorsOptions({ NODE_ENV: 'production', CORS_ORIGIN: '*' }),
        /Wildcard CORS_ORIGIN/
      );
      const valid = buildCorsOptions({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://admin.tenzal.com, https://tenzal.com',
      });
      assert.strictEqual(valid.credentials, true);
    });

    await checkAsync('Allowed origin receives Access-Control-Allow-Origin', async () => {
      const res = await httpRequest(port, 'GET', '/api/health', {
        headers: { Origin: 'http://localhost:5173' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['access-control-allow-origin'], 'http://localhost:5173');
      assert.strictEqual(res.headers['access-control-allow-credentials'], 'true');
    });

    await checkAsync('Disallowed origin is rejected with 403 and no ACAO header', async () => {
      const res = await httpRequest(port, 'GET', '/api/health', {
        headers: { Origin: 'https://evil.example.com' },
      });
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.headers['access-control-allow-origin'], undefined);
    });

    await checkAsync('OPTIONS preflight succeeds for allowed origin', async () => {
      const res = await httpRequest(port, 'OPTIONS', '/api/health', {
        headers: {
          Origin: 'http://localhost:5173',
          'Access-Control-Request-Method': 'GET',
        },
      });
      assert.strictEqual(res.status, 204);
      assert.strictEqual(res.headers['access-control-allow-origin'], 'http://localhost:5173');
    });

    console.log('\n--- 4. Room Availability PII Protection ---');

    await checkAsync('GET /api/rooms/:id/availability never exposes guest PII or booking reference', async () => {
      const res = await httpRequest(
        port,
        'GET',
        '/api/rooms/1/availability?checkIn=2026-06-21&checkOut=2026-06-23'
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.is_available, false);
      assert.ok(Array.isArray(res.body.data.conflicting_bookings));
      assert.ok(res.body.data.conflicting_bookings.length > 0);
      const conflict = res.body.data.conflicting_bookings[0];
      assert.deepStrictEqual(Object.keys(conflict).sort(), ['check_in', 'check_out']);
      assert.strictEqual(conflict.guest_name, undefined);
      assert.strictEqual(conflict.guest_email, undefined);
      assert.strictEqual(conflict.reference, undefined);
      assert.strictEqual(conflict.id, undefined);
    });

    console.log('\n--- 5. Public About Content Protection ---');

    await checkAsync('GET /api/about hides draft content publicly', async () => {
      const res = await httpRequest(port, 'GET', '/api/about');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.status, 'published');
      assert.ok(!String(res.body.data.content).includes('Draft content'));
      assert.strictEqual(res.body.data.updated_by_name, undefined);
    });

    await checkAsync('Guest cannot access /api/about/manage (403)', async () => {
      const res = await httpRequest(port, 'GET', '/api/about/manage', {
        headers: { Authorization: `Bearer ${guestToken}` },
      });
      assert.strictEqual(res.status, 403);
    });

    await checkAsync('Admin can access /api/about/manage and view draft', async () => {
      const res = await httpRequest(port, 'GET', '/api/about/manage', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.status, 'draft');
    });

    console.log('\n--- 6. Input & Route ID Validation ---');

    await checkAsync('Invalid numeric route IDs return 400', async () => {
      const r1 = await httpRequest(port, 'GET', '/api/users/abc', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const r2 = await httpRequest(port, 'GET', '/api/rooms/-1');
      const r3 = await httpRequest(port, 'GET', '/api/bookings/1abc', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(r1.status, 400);
      assert.strictEqual(r2.status, 400);
      assert.strictEqual(r3.status, 400);
    });

    await checkAsync('PUT /api/users/:id rejects empty body and disallowed fields', async () => {
      const emptyRes = await httpRequest(port, 'PUT', '/api/users/4', {
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {},
      });
      const privRes = await httpRequest(port, 'PUT', '/api/users/4', {
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { password_hash: 'hacked', role_id: 1 },
      });
      const badEmailRes = await httpRequest(port, 'PUT', '/api/users/4', {
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { email: 'not-an-email' },
      });
      assert.strictEqual(emptyRes.status, 400);
      assert.strictEqual(privRes.status, 400);
      assert.strictEqual(badEmailRes.status, 400);
    });

    await checkAsync('PUT /api/users/:id accepts valid admin update', async () => {
      const res = await httpRequest(port, 'PUT', '/api/users/4', {
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { country: 'Sri Lanka' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.country, 'Sri Lanka');
    });

    await checkAsync('Invalid pagination on GET /api/bookings returns 400', async () => {
      const res = await httpRequest(port, 'GET', '/api/bookings?page=-1&limit=abc', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(res.status, 400);
    });

    console.log('\n--- 7. Error Handling & RBAC ---');

    await checkAsync('Malformed JSON body returns 400 instead of 500', async () => {
      const res = await httpRequest(port, 'POST', '/api/auth/login', {
        headers: { 'Content-Type': 'application/json' },
        body: '{"email":',
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
    });

    check('Production error handler hides stack traces and internal 500 messages', () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      let capturedStatus = null;
      let capturedBody = null;
      const mockRes = {
        status(code) {
          capturedStatus = code;
          return this;
        },
        json(payload) {
          capturedBody = payload;
        },
      };
      try {
        errorHandler(
          new Error('SELECT * FROM secret_table failed: password=123'),
          { method: 'GET', originalUrl: '/api/test' },
          mockRes,
          () => {}
        );
        assert.strictEqual(capturedStatus, 500);
        assert.strictEqual(capturedBody.message, 'Internal server error.');
        assert.strictEqual(capturedBody.stack, undefined);
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });

    await checkAsync('Guest cannot access admin-only GET /api/users (403)', async () => {
      const res = await httpRequest(port, 'GET', '/api/users', {
        headers: { Authorization: `Bearer ${guestToken}` },
      });
      assert.strictEqual(res.status, 403);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  console.log('\n====================================================');
  console.log(` SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('====================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal error in verifySecurityHardening:', err);
  process.exit(1);
});
