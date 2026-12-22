/**
 * Phase 1 Comprehensive Backend & Real PostgreSQL Verification Suite (P1-02, P1-03, P1-04)
 *
 * Tests against a REAL disposable PostgreSQL database when DB_USE_MEMORY is not 'true'.
 * Verifies:
 *   - P1-02: Canonical DB init, production dev-seed guard, verified bcrypt hashes for all seeded users,
 *            reconciled bookings, food categories/items/specials endpoints, idempotent food seeds.
 *   - P1-03: Cross-module FKs & indexes in PostgreSQL, FK 23503 enforcement, booking user_id ownership,
 *            food order integer customer_id / room_id / changed_by_user_id persistence.
 *   - P1-04: Admin self-deactivation & last-admin protection on PUT/PATCH/DELETE (including concurrency),
 *            concurrency-safe booking reference sequence, booking status transition state machine,
 *            cancelled-booking reactivation double-booking prevention, strict input & URL scheme validation,
 *            trust proxy config safety, and JWT revocation on password change / role change / logout.
 */

const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

const db = require('../config/db');
const app = require('../server');
const jwt = require('jsonwebtoken');
const { JWT_SECRET, JWT_ISSUER, JWT_AUDIENCE } = require('../middleware/auth');
const { resolveTrustProxy } = require('../config/trustProxyConfig');
const { initializeDatabase } = require('../database/initDb');
const { authLimiter, passwordLimiter, bookingCreateLimiter } = require('../middleware/rateLimiter');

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

function httpRequest(port, method, reqPath, { token = null, body = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const reqHeaders = { ...headers };
    if (token) reqHeaders.Authorization = `Bearer ${token}`;

    let payload = null;
    if (body !== null) {
      payload = typeof body === 'string' ? body : JSON.stringify(body);
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method, headers: reqHeaders },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          let parsed = raw;
          try {
            parsed = JSON.parse(raw);
          } catch {
            // keep raw
          }
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function login(port, email, password = 'Password123!') {
  const res = await httpRequest(port, 'POST', '/api/auth/login', {
    body: { email, password },
  });
  return res;
}

async function run() {
  console.log('===================================================================');
  console.log(' TENZAL Luxury Resort - Phase 1 Backend & PostgreSQL Test Suite');
  console.log(` Mode: ${db.isMemoryMode() ? 'IN-MEMORY' : 'REAL POSTGRESQL'}`);
  console.log('===================================================================');

  if (db.isMemoryMode()) {
    throw new Error('verifyPhase1Backend.js must be executed against a real disposable PostgreSQL database (DB_USE_MEMORY=false).');
  }

  // Ensure canonical init & dev seed on fresh disposable DB
  await initializeDatabase({ seedMenu: true, seedDev: true });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  try {
    // -------------------------------------------------------------------------
    // 1. P1-02: Database Initialization, Bcrypt Seeds, & Food Menu Seeds
    // -------------------------------------------------------------------------
    console.log('\n--- 1. P1-02: Schema, Bcrypt Seeds, & Food Menu Idempotency ---');

    check('initDb.js --seed-dev strictly refuses execution when NODE_ENV=production', () => {
      const res = spawnSync(process.execPath, ['database/initDb.js', '--seed-dev'], {
        cwd: path.resolve(__dirname, '..'),
        env: { ...process.env, NODE_ENV: 'production' },
        encoding: 'utf8',
        timeout: 8000,
      });
      assert.notStrictEqual(res.status, 0);
      assert.ok(
        (res.stderr + res.stdout).includes('Refusing to run development seed data'),
        `Unexpected output: ${res.stderr} ${res.stdout}`
      );
    });

    await checkAsync('All 6 active seeded users authenticate against real PostgreSQL with verified bcrypt hashes', async () => {
      const activeEmails = [
        'admin@tenzal.com',
        'kasun@tenzal.com',
        'amelia@example.com',
        'nimal@email.com',
        'sofia@email.com',
        'oliver@example.com',
      ];
      for (const email of activeEmails) {
        const res = await login(port, email, 'Password123!');
        assert.strictEqual(res.status, 200, `Login failed for ${email}: HTTP ${res.status}`);
        assert.ok(res.body?.data?.token, `Missing JWT for ${email}`);
      }
      // Inactive user verifies bcrypt match and returns 403 ACCOUNT_DEACTIVATED (not 401)
      const inactive = await login(port, 'mfernando@tenzal.com', 'Password123!');
      assert.strictEqual(inactive.status, 403);
      assert.strictEqual(inactive.body?.code, 'ACCOUNT_DEACTIVATED');
    });

    await checkAsync('Seeded bookings are reconciled with valid users(id) and matching emails', async () => {
      const { rows } = await db.query(
        `SELECT b.id, b.reference, b.guest_email, b.user_id, u.email AS user_email
         FROM bookings b
         JOIN users u ON u.id = b.user_id
         ORDER BY b.id ASC`
      );
      assert.ok(rows.length >= 4, `Expected at least 4 reconciled bookings, got ${rows.length}`);
      for (const row of rows) {
        assert.strictEqual(row.guest_email.toLowerCase(), row.user_email.toLowerCase());
      }
    });

    await checkAsync('GET /api/food/categories, /api/food/items, and /api/food/specials return seeded catalog', async () => {
      const cats = await httpRequest(port, 'GET', '/api/food/categories');
      assert.strictEqual(cats.status, 200);
      assert.strictEqual(cats.body.count, 5);

      const itemsAvail = await httpRequest(port, 'GET', '/api/food/items');
      assert.strictEqual(itemsAvail.status, 200);
      assert.strictEqual(itemsAvail.body.count, 14);

      const itemsAll = await httpRequest(port, 'GET', '/api/food/items?available=all');
      assert.strictEqual(itemsAll.status, 200);
      assert.strictEqual(itemsAll.body.count, 15);

      const specials = await httpRequest(port, 'GET', '/api/food/specials');
      assert.strictEqual(specials.status, 200);
      assert.strictEqual(specials.body.count, 3);
    });

    await checkAsync('Food menu seed is idempotent and preserves administrator edits on re-run', async () => {
      await db.query("UPDATE food_items SET price = 5555.00, name = 'Chef Edited Acai Bowl' WHERE item_id = 1");
      const sql = fs.readFileSync(path.resolve(__dirname, '../database/002_seed_food_menu.sql'), 'utf8');
      await db.query(sql);

      const { rows: edited } = await db.query('SELECT name, price FROM food_items WHERE item_id = 1');
      assert.strictEqual(edited[0].name, 'Chef Edited Acai Bowl');
      assert.strictEqual(Number(edited[0].price), 5555);

      const { rows: counts } = await db.query(
        'SELECT (SELECT COUNT(*)::int FROM food_categories) AS c, (SELECT COUNT(*)::int FROM food_items) AS i'
      );
      assert.strictEqual(counts[0].c, 5);
      assert.strictEqual(counts[0].i, 15);
    });

    // -------------------------------------------------------------------------
    // 2. P1-03: Foreign Keys, Indexes, and Relational Ownership
    // -------------------------------------------------------------------------
    console.log('\n--- 2. P1-03: Foreign Keys, Indexes & Relational Integrity ---');

    const adminToken = (await login(port, 'admin@tenzal.com')).body.data.token;
    const staffToken = (await login(port, 'kasun@tenzal.com')).body.data.token;
    const ameliaToken = (await login(port, 'amelia@example.com')).body.data.token;
    const nimalToken = (await login(port, 'nimal@email.com')).body.data.token;

    await checkAsync('All 4 cross-module foreign keys and 5 relational indexes exist in PostgreSQL', async () => {
      const fkRes = await db.query(
        `SELECT conname FROM pg_constraint
         WHERE conname IN ('fk_bookings_user_id','fk_orders_customer_id','fk_orders_room_id','fk_order_status_history_changed_by_user')`
      );
      assert.strictEqual(fkRes.rows.length, 4);

      const idxRes = await db.query(
        `SELECT indexname FROM pg_indexes
         WHERE indexname IN ('idx_bookings_user_id','idx_bookings_status','idx_orders_customer_id','idx_orders_room_id','idx_order_status_history_changed_by_user_id')`
      );
      assert.strictEqual(idxRes.rows.length, 5);
    });

    await checkAsync('PostgreSQL rejects invalid FK inserts with SQLSTATE 23503 across all 4 relationships', async () => {
      await assert.rejects(
        () =>
          db.query(
            `INSERT INTO bookings (reference, room_id, user_id, guest_name, check_in, check_out, total_amount, status)
             VALUES ('TZ-99901', 1, 999999, 'Ghost', '2027-01-01', '2027-01-02', 120, 'pending')`
          ),
        (err) => err.code === '23503'
      );

      await assert.rejects(
        () =>
          db.query(
            `INSERT INTO orders (order_code, room_id, room_number, room_name, customer_id, subtotal, service_charge, total_amount, status)
             VALUES ('ORD-20261214-FK0001', 1, 'Room 3', 'Uva Valley View Room — Room 3', 999999, 1000, 100, 1100, 'Pending')`
          ),
        (err) => err.code === '23503'
      );

      await assert.rejects(
        () =>
          db.query(
            `INSERT INTO orders (order_code, room_id, room_number, room_name, customer_id, subtotal, service_charge, total_amount, status)
             VALUES ('ORD-20261214-FK0002', 999999, 'Room 9', 'Invalid Room', 4, 1000, 100, 1100, 'Pending')`
          ),
        (err) => err.code === '23503'
      );
    });

    await checkAsync('Guest booking creation binds user_id and enforces strict ownership on GET /api/bookings/:id', async () => {
      const created = await httpRequest(port, 'POST', '/api/bookings', {
        token: ameliaToken,
        body: {
          room_id: 1,
          guest_name: 'Amelia Hart',
          guest_email: 'spoof@attacker.com',
          user_id: 5,
          guest_count: 1,
          check_in: '2027-02-01',
          check_out: '2027-02-03',
          status: 'confirmed',
        },
      });
      assert.strictEqual(created.status, 201);
      assert.strictEqual(created.body.data.user_id, 4);
      assert.strictEqual(created.body.data.guest_email, 'amelia@example.com');
      assert.strictEqual(created.body.data.status, 'pending');

      const bookingId = created.body.data.id;
      const ownRead = await httpRequest(port, 'GET', `/api/bookings/${bookingId}`, { token: ameliaToken });
      assert.strictEqual(ownRead.status, 200);

      const otherGuestRead = await httpRequest(port, 'GET', `/api/bookings/${bookingId}`, { token: nimalToken });
      assert.strictEqual(otherGuestRead.status, 403);

      const adminRead = await httpRequest(port, 'GET', `/api/bookings/${bookingId}`, { token: adminToken });
      assert.strictEqual(adminRead.status, 200);
    });

    await checkAsync('Food order creation & staff transition persist real integer FKs (customer_id, room_id, changed_by_user_id)', async () => {
      // Amelia (user 4) has active checked_in stay TZ-1049 in Room 3 (room_id = 1)
      const orderRes = await httpRequest(port, 'POST', '/api/food/orders', {
        token: ameliaToken,
        body: {
          room_number: 'Room 3',
          room_name: 'Uva Valley View Room — Room 3',
          items: [{ item_id: 6, quantity: 2 }],
        },
      });
      assert.strictEqual(orderRes.status, 201, `Food order failed: ${JSON.stringify(orderRes.body)}`);
      assert.strictEqual(orderRes.body.data.customer_id, 4);
      assert.strictEqual(orderRes.body.data.room_id, 1);
      assert.ok(orderRes.body.data.booking_id, 'Guest food order must link to active booking_id');

      const orderCode = orderRes.body.data.order_code;
      const orderId = orderRes.body.data.order_id;

      // Verify integer FK in order_status_history in PostgreSQL directly (stripped from guest response for privacy)
      const histRow = await db.query(
        'SELECT changed_by_user_id FROM order_status_history WHERE order_id = $1 ORDER BY history_id ASC LIMIT 1',
        [orderId]
      );
      assert.strictEqual(histRow.rows[0].changed_by_user_id, 4);

      // Verify FK rejection on order_status_history.changed_by_user_id
      await assert.rejects(
        () =>
          db.query(
            `INSERT INTO order_status_history (order_id, previous_status, new_status, changed_by_user_id)
             VALUES ($1, 'Pending', 'In Kitchen', 999999)`,
            [orderId]
          ),
        (err) => err.code === '23503'
      );

      const trans = await httpRequest(port, 'PATCH', `/api/food/orders/code/${orderCode}/status`, {
        token: staffToken,
        body: { status: 'In Kitchen', change_reason: 'Chef started preparation' },
      });
      assert.strictEqual(trans.status, 200);
      assert.strictEqual(trans.body.data.history.changed_by_user_id, 2);

      // Guest my-orders returns Amelia's order and excludes Nimal
      const myOrders = await httpRequest(port, 'GET', '/api/food/orders/my-orders', { token: ameliaToken });
      assert.strictEqual(myOrders.status, 200);
      assert.ok(myOrders.body.data.some((o) => o.order_code === orderCode));
    });

    // -------------------------------------------------------------------------
    // 3. P1-04: Admin Protection, Booking Integrity, Validators, Trust Proxy & JWT Revocation
    // -------------------------------------------------------------------------
    console.log('\n--- 3. P1-04: Admin Protection & Concurrency Safety ---');

    await checkAsync('PUT /api/users/:id blocks admin self-deactivation and last-admin demotion', async () => {
      const selfDeact = await httpRequest(port, 'PUT', '/api/users/1', {
        token: adminToken,
        body: { is_active: false },
      });
      assert.strictEqual(selfDeact.status, 400);

      const demoteLast = await httpRequest(port, 'PUT', '/api/users/1', {
        token: adminToken,
        body: { role: 'staff' },
      });
      assert.strictEqual(demoteLast.status, 400);

      const patchLast = await httpRequest(port, 'PATCH', '/api/users/1/role', {
        token: adminToken,
        body: { role: 'guest' },
      });
      assert.strictEqual(patchLast.status, 400);

      const delSelf = await httpRequest(port, 'DELETE', '/api/users/1', {
        token: adminToken,
      });
      assert.strictEqual(delSelf.status, 400);
    });

    await checkAsync('Concurrent admin demotions preserve at least one active administrator', async () => {
      const secondAdminRes = await httpRequest(port, 'POST', '/api/users', {
        token: adminToken,
        body: {
          name: 'Second Admin',
          email: `admin2_${Date.now()}@tenzal.com`,
          password: 'Password123!',
          role: 'admin',
        },
      });
      assert.strictEqual(secondAdminRes.status, 201);
      const secondAdminId = secondAdminRes.body.data.id;
      const secondAdminToken = (await login(port, secondAdminRes.body.data.email, 'Password123!')).body.data.token;

      // Attempt to concurrently demote both active admins at the exact same instant
      const [r1, r2] = await Promise.all([
        httpRequest(port, 'PUT', `/api/users/${secondAdminId}`, {
          token: adminToken,
          body: { role: 'staff' },
        }),
        httpRequest(port, 'PUT', '/api/users/1', {
          token: secondAdminToken,
          body: { role: 'staff' },
        }),
      ]);

      const successes = [r1, r2].filter((r) => r.status === 200).length;
      const rejections = [r1, r2].filter((r) => r.status === 400 || r.status === 401 || r.status === 403).length;
      assert.strictEqual(successes, 1, `Expected exactly 1 demotion to succeed, got statuses ${r1.status}, ${r2.status}`);
      assert.strictEqual(rejections, 1);

      const { rows } = await db.query(
        `SELECT COUNT(*)::int AS active_admins
         FROM users u JOIN roles r ON u.role_id = r.id
         WHERE r.name = 'admin' AND u.is_active = TRUE`
      );
      assert.ok(rows[0].active_admins >= 1, 'At least one active admin must remain');

      // Restore admin #1 if demoted so remaining tests can use admin #1 cleanly
      if (r2.status === 200) {
        await db.query("UPDATE users SET role_id = 1, token_version = 0 WHERE id = 1");
      }
      await db.query('DELETE FROM users WHERE id = $1', [secondAdminId]);
    });

    await checkAsync('POST /api/users requires explicit password (no Password123! default fallback)', async () => {
      const noPass = await httpRequest(port, 'POST', '/api/users', {
        token: adminToken,
        body: { name: 'No Password Staff', email: 'nopass@tenzal.com', role: 'staff' },
      });
      assert.strictEqual(noPass.status, 400);
    });

    console.log('\n--- 4. P1-04: Booking Concurrency, Transitions & Double-Booking Guard ---');

    const freshAdminToken = (await login(port, 'admin@tenzal.com')).body.data.token;

    await checkAsync('Concurrent booking creation produces unique sequential TZ-NNNN references without race collisions', async () => {
      const parallelRequests = [];
      for (let i = 0; i < 6; i++) {
        const roomId = (i % 3) + 1;
        const startDay = String(1 + i * 3).padStart(2, '0');
        const endDay = String(3 + i * 3).padStart(2, '0');
        parallelRequests.push(
          httpRequest(port, 'POST', '/api/bookings', {
            token: freshAdminToken,
            body: {
              room_id: roomId,
              guest_name: `Concurrent Guest ${i + 1}`,
              guest_email: `concurrent${i + 1}@example.com`,
              guest_count: 1,
              check_in: `2027-05-${startDay}`,
              check_out: `2027-05-${endDay}`,
              status: 'confirmed',
            },
          })
        );
      }

      const results = await Promise.all(parallelRequests);
      for (const r of results) {
        assert.strictEqual(r.status, 201, `Concurrent booking failed: ${JSON.stringify(r.body)}`);
      }
      const refs = results.map((r) => r.body.data.reference);
      assert.strictEqual(new Set(refs).size, 6, `Duplicate booking references generated: ${refs.join(', ')}`);
      for (const ref of refs) {
        assert.match(ref, /^TZ-\d+$/);
      }
    });

    await checkAsync('Booking status transitions enforce lifecycle and block cancelled-booking double-booking reactivation', async () => {
      // Create booking A
      const bookingA = await httpRequest(port, 'POST', '/api/bookings', {
        token: freshAdminToken,
        body: {
          room_id: 1,
          guest_name: 'Lifecycle Guest A',
          guest_email: 'amelia@example.com',
          guest_count: 1,
          check_in: '2027-07-10',
          check_out: '2027-07-12',
          status: 'pending',
        },
      });
      assert.strictEqual(bookingA.status, 201);
      const idA = bookingA.body.data.id;

      // Invalid transition: pending -> completed must be rejected (422)
      const invalidJump = await httpRequest(port, 'PATCH', `/api/bookings/${idA}/status`, {
        token: freshAdminToken,
        body: { status: 'completed' },
      });
      assert.strictEqual(invalidJump.status, 422);

      // Cancel booking A
      const cancelA = await httpRequest(port, 'PATCH', `/api/bookings/${idA}/status`, {
        token: freshAdminToken,
        body: { status: 'cancelled' },
      });
      assert.strictEqual(cancelA.status, 200);

      // Create booking B on the exact same room & dates (allowed since A is cancelled)
      const bookingB = await httpRequest(port, 'POST', '/api/bookings', {
        token: freshAdminToken,
        body: {
          room_id: 1,
          guest_name: 'Lifecycle Guest B',
          guest_email: 'nimal@email.com',
          guest_count: 1,
          check_in: '2027-07-10',
          check_out: '2027-07-12',
          status: 'confirmed',
        },
      });
      assert.strictEqual(bookingB.status, 201);
      const idB = bookingB.body.data.id;

      // Attempt to reactivate A via PATCH -> MUST fail with 409 Conflict
      const reactivatePatch = await httpRequest(port, 'PATCH', `/api/bookings/${idA}/status`, {
        token: freshAdminToken,
        body: { status: 'confirmed' },
      });
      assert.strictEqual(reactivatePatch.status, 409);

      // Attempt to reactivate A via PUT -> MUST also fail with 409 Conflict
      const reactivatePut = await httpRequest(port, 'PUT', `/api/bookings/${idA}`, {
        token: freshAdminToken,
        body: { status: 'pending' },
      });
      assert.strictEqual(reactivatePut.status, 409);

      // Transition B confirmed -> completed, then verify terminal completed cannot be reverted
      const completeB = await httpRequest(port, 'PATCH', `/api/bookings/${idB}/status`, {
        token: freshAdminToken,
        body: { status: 'completed' },
      });
      assert.strictEqual(completeB.status, 200);

      const revertCompleted = await httpRequest(port, 'PATCH', `/api/bookings/${idB}/status`, {
        token: freshAdminToken,
        body: { status: 'cancelled' },
      });
      assert.strictEqual(revertCompleted.status, 422);
    });

    console.log('\n--- 5. P1-04: Input Validation, URL Schemes, Trust Proxy & JWT Revocation ---');

    await checkAsync('Validators reject non-integer counts, invalid calendar dates, and javascript: URL schemes', async () => {
      const badDecimalCount = await httpRequest(port, 'POST', '/api/bookings', {
        token: freshAdminToken,
        body: {
          room_id: 1,
          guest_name: 'Decimal Test',
          guest_count: 1.5,
          check_in: '2027-08-01',
          check_out: '2027-08-03',
        },
      });
      assert.strictEqual(badDecimalCount.status, 400);

      const badCalendarDate = await httpRequest(port, 'POST', '/api/bookings', {
        token: freshAdminToken,
        body: {
          room_id: 1,
          guest_name: 'Bad Date Guest',
          guest_count: 1,
          check_in: '2027-02-31',
          check_out: '2027-03-02',
        },
      });
      assert.strictEqual(badCalendarDate.status, 400);

      const badRoomUrl = await httpRequest(port, 'POST', '/api/rooms', {
        token: freshAdminToken,
        body: {
          room_number: '88',
          name: 'XSS Room Test',
          price_per_night: 150,
          capacity: 2,
          image_url: 'javascript:alert(1)',
        },
      });
      assert.strictEqual(badRoomUrl.status, 400);

      const badAvatarUrl = await httpRequest(port, 'PUT', '/api/users/profile', {
        token: ameliaToken,
        body: { avatar_url: 'javascript:alert(document.cookie)' },
      });
      assert.strictEqual(badAvatarUrl.status, 400);
    });

    check('Trust proxy configuration defaults safely to false and rejects wildcard true/*', () => {
      assert.strictEqual(resolveTrustProxy({}), false);
      assert.strictEqual(resolveTrustProxy({ TRUST_PROXY: 'false' }), false);
      assert.strictEqual(resolveTrustProxy({ TRUST_PROXY: '1' }), 1);
      assert.strictEqual(resolveTrustProxy({ TRUST_PROXY: 'loopback' }), 'loopback');
      assert.deepStrictEqual(resolveTrustProxy({ TRUST_PROXY: 'loopback, 10.0.0.0/8' }), ['loopback', '10.0.0.0/8']);
      assert.strictEqual(resolveTrustProxy({ TRUST_PROXY: '::1/128' }), '::1/128');
      assert.strictEqual(resolveTrustProxy({ TRUST_PROXY: '2001:db8::1/64' }), '2001:db8::1/64');
      assert.throws(() => resolveTrustProxy({ TRUST_PROXY: '::::' }), /Invalid TRUST_PROXY/);
      assert.throws(() => resolveTrustProxy({ TRUST_PROXY: 'true' }), /Unsafe TRUST_PROXY/);
      assert.throws(() => resolveTrustProxy({ TRUST_PROXY: '*' }), /Unsafe TRUST_PROXY/);
    });

    await checkAsync('Password change, role change, and logout immediately revoke existing JWTs (401 TOKEN_REVOKED)', async () => {
      // Register dedicated test user
      const testEmail = `revoketest_${Date.now()}@example.com`;
      const reg = await httpRequest(port, 'POST', '/api/auth/register', {
        body: { name: 'Revoke Test', email: testEmail, password: 'Password123!' },
      });
      assert.strictEqual(reg.status, 201);
      const tokenV0 = reg.body.data.token;
      const userId = reg.body.data.user.id;

      // Password change revokes tokenV0
      const chg = await httpRequest(port, 'PUT', '/api/auth/change-password', {
        token: tokenV0,
        body: { currentPassword: 'Password123!', newPassword: 'NewPassword456!' },
      });
      assert.strictEqual(chg.status, 200);

      const useV0 = await httpRequest(port, 'GET', '/api/auth/me', { token: tokenV0 });
      assert.strictEqual(useV0.status, 401);
      assert.strictEqual(useV0.body.code, 'TOKEN_REVOKED');

      // Login with new password yields valid tokenV1
      const loginV1 = await login(port, testEmail, 'NewPassword456!');
      assert.strictEqual(loginV1.status, 200);
      const tokenV1 = loginV1.body.data.token;
      const meV1 = await httpRequest(port, 'GET', '/api/auth/me', { token: tokenV1 });
      assert.strictEqual(meV1.status, 200);

      // Admin role change revokes tokenV1
      const roleUp = await httpRequest(port, 'PATCH', `/api/users/${userId}/role`, {
        token: freshAdminToken,
        body: { role: 'staff' },
      });
      assert.strictEqual(roleUp.status, 200);

      const useV1 = await httpRequest(port, 'GET', '/api/auth/me', { token: tokenV1 });
      assert.strictEqual(useV1.status, 401);
      assert.strictEqual(useV1.body.code, 'TOKEN_REVOKED');

      // Login again -> tokenV2 -> logout revokes tokenV2
      const tokenV2 = (await login(port, testEmail, 'NewPassword456!')).body.data.token;
      const logoutRes = await httpRequest(port, 'POST', '/api/auth/logout', { token: tokenV2 });
      assert.strictEqual(logoutRes.status, 200);

      const useV2 = await httpRequest(port, 'GET', '/api/auth/me', { token: tokenV2 });
      assert.strictEqual(useV2.status, 401);
      assert.strictEqual(useV2.body.code, 'TOKEN_REVOKED');
    });

    console.log('\n--- 6. Review Corrections: Logout Atomicity, Clock Skew, PG DATE, Completed Guard, Counts & Hygiene ---');
    authLimiter._resetForTests();
    passwordLimiter._resetForTests();
    bookingCreateLimiter._resetForTests();

    await checkAsync('Already-revoked JWT logout cannot invalidate newer active session; concurrent logout increments token_version strictly once', async () => {
      const email = `logout_atomic_${Date.now()}@example.com`;
      const created = await httpRequest(port, 'POST', '/api/users', {
        token: freshAdminToken,
        body: { name: 'Logout Atomic Guest', email, password: 'Password123!', role: 'guest' },
      });
      assert.strictEqual(created.status, 201);
      const userId = created.body.data.id;
      const loginV0 = await login(port, email, 'Password123!');
      assert.strictEqual(loginV0.status, 200);
      const tokenV0 = loginV0.body.data.token;

      // Fire 5 concurrent logout requests with the exact same valid tokenV0
      const concurrentLogouts = await Promise.all(
        Array.from({ length: 5 }, () => httpRequest(port, 'POST', '/api/auth/logout', { token: tokenV0 }))
      );
      for (const r of concurrentLogouts) {
        assert.strictEqual(r.status, 200);
      }

      const verAfterConcurrent = await db.query('SELECT token_version FROM users WHERE id = $1', [userId]);
      assert.strictEqual(
        Number(verAfterConcurrent.rows[0].token_version),
        1,
        `Expected token_version=1 after 5 concurrent logouts, got ${verAfterConcurrent.rows[0].token_version}`
      );

      // User logs back in -> receives active tokenV1
      const loginV1 = await login(port, email, 'Password123!');
      assert.strictEqual(loginV1.status, 200);
      const tokenV1 = loginV1.body.data.token;

      // Replay already-revoked tokenV0 against POST /api/auth/logout -> MUST NOT bump token_version or kill tokenV1
      const replayLogout = await httpRequest(port, 'POST', '/api/auth/logout', { token: tokenV0 });
      assert.strictEqual(replayLogout.status, 200);

      const verAfterReplay = await db.query('SELECT token_version FROM users WHERE id = $1', [userId]);
      assert.strictEqual(
        Number(verAfterReplay.rows[0].token_version),
        1,
        'Revoked token replay must not increment token_version'
      );

      const activeCheck = await httpRequest(port, 'GET', '/api/auth/me', { token: tokenV1 });
      assert.strictEqual(activeCheck.status, 200, 'Active newer session must remain valid after stale logout replay');
    });

    await checkAsync('Password change with simulated PG/Node clock skew accepts newly issued JWT while rejecting legacy tokens', async () => {
      const email = `clockskew_${Date.now()}@example.com`;
      const created = await httpRequest(port, 'POST', '/api/users', {
        token: freshAdminToken,
        body: { name: 'Clock Skew Guest', email, password: 'Password123!', role: 'guest' },
      });
      assert.strictEqual(created.status, 201);
      const userId = created.body.data.id;
      const initialLogin = await login(port, email, 'Password123!');
      assert.strictEqual(initialLogin.status, 200);
      const oldToken = initialLogin.body.data.token;

      // Change password (bumps token_version 0 -> 1)
      const chg = await httpRequest(port, 'PUT', '/api/auth/change-password', {
        token: oldToken,
        body: { currentPassword: 'Password123!', newPassword: 'ClockSafe99!' },
      });
      assert.strictEqual(chg.status, 200);

      // Simulate PostgreSQL host clock running 120 seconds ahead of Node.js server clock
      await db.query(
        "UPDATE users SET password_changed_at = CURRENT_TIMESTAMP + INTERVAL '120 seconds' WHERE id = $1",
        [userId]
      );

      // Newly issued token carries token_version=1 -> must SUCCEED despite PG clock skew
      const freshLogin = await login(port, email, 'ClockSafe99!');
      assert.strictEqual(freshLogin.status, 200);
      const freshRes = await httpRequest(port, 'GET', '/api/auth/me', { token: freshLogin.body.data.token });
      assert.strictEqual(freshRes.status, 200, 'Newly issued token with matching token_version must not be rejected by DB clock skew');

      // Legacy backward-compatibility check: a user at token_version=0 with password_changed_at in future
      // must still reject a legacy JWT lacking token_version claim
      const legacyEmail = `legacy_${Date.now()}@example.com`;
      const legCreated = await httpRequest(port, 'POST', '/api/users', {
        token: freshAdminToken,
        body: { name: 'Legacy Token Guest', email: legacyEmail, password: 'Password123!', role: 'guest' },
      });
      assert.strictEqual(legCreated.status, 201);
      const legUser = legCreated.body.data;
      await db.query(
        "UPDATE users SET password_changed_at = CURRENT_TIMESTAMP + INTERVAL '120 seconds' WHERE id = $1",
        [legUser.id]
      );
      const legacyToken = jwt.sign({ id: legUser.id, email: legUser.email, role: 'guest' }, JWT_SECRET, {
        algorithm: 'HS256',
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        expiresIn: '1h',
      });
      const legRes = await httpRequest(port, 'GET', '/api/auth/me', { token: legacyToken });
      assert.strictEqual(legRes.status, 401);
      assert.strictEqual(legRes.body.code, 'TOKEN_REVOKED');
    });

    await checkAsync('PostgreSQL DATE OID 1082 returns canonical YYYY-MM-DD (no UTC+ off-by-one) and single-date update recalculates nights accurately', async () => {
      // Seeded booking 1 is Room 1: 2026-06-21 -> 2026-06-23
      const avail = await httpRequest(
        port,
        'GET',
        '/api/rooms/1/availability?checkIn=2026-06-21&checkOut=2026-06-23'
      );
      assert.strictEqual(avail.status, 200);
      assert.strictEqual(avail.body.data.is_available, false);
      assert.strictEqual(avail.body.data.conflicting_bookings[0].check_in, '2026-06-21');
      assert.strictEqual(avail.body.data.conflicting_bookings[0].check_out, '2026-06-23');

      const singleBooking = await httpRequest(port, 'GET', '/api/bookings/1', { token: freshAdminToken });
      assert.strictEqual(singleBooking.status, 200);
      assert.strictEqual(singleBooking.body.data.check_in, '2026-06-21');
      assert.strictEqual(singleBooking.body.data.check_out, '2026-06-23');

      // Create booking 2027-09-10 -> 2027-09-12 (2 nights), then update ONLY check_out
      const room1Row = await db.query('SELECT price_per_night FROM rooms WHERE id = 1');
      const room1Rate = Number(room1Row.rows[0].price_per_night);
      const created = await httpRequest(port, 'POST', '/api/bookings', {
        token: freshAdminToken,
        body: {
          room_id: 1,
          guest_name: 'Date TZ Guest',
          guest_email: 'amelia@example.com',
          guest_count: 1,
          check_in: '2027-09-10',
          check_out: '2027-09-12',
          status: 'pending',
        },
      });
      assert.strictEqual(created.status, 201);
      assert.strictEqual(created.body.data.check_in, '2027-09-10');
      assert.strictEqual(created.body.data.check_out, '2027-09-12');
      assert.strictEqual(created.body.data.total_amount, (room1Rate * 2).toFixed(2));

      const updatedOutOnly = await httpRequest(port, 'PUT', `/api/bookings/${created.body.data.id}`, {
        token: freshAdminToken,
        body: { check_out: '2027-09-14' },
      });
      assert.strictEqual(updatedOutOnly.status, 200);
      assert.strictEqual(updatedOutOnly.body.data.check_in, '2027-09-10');
      assert.strictEqual(updatedOutOnly.body.data.check_out, '2027-09-14');
      assert.strictEqual(updatedOutOnly.body.data.nights, 4);
      assert.strictEqual(updatedOutOnly.body.data.total_amount, (room1Rate * 4).toFixed(2));
    });

    await checkAsync('Completed booking rejects structural room/date/guest_count changes (422) while permitting notes updates', async () => {
      // Seeded booking 1 has status='completed'
      const badRoom = await httpRequest(port, 'PUT', '/api/bookings/1', {
        token: freshAdminToken,
        body: { room_id: 2 },
      });
      assert.strictEqual(badRoom.status, 422);

      const badCheckIn = await httpRequest(port, 'PUT', '/api/bookings/1', {
        token: freshAdminToken,
        body: { check_in: '2026-06-20' },
      });
      assert.strictEqual(badCheckIn.status, 422);

      const badCheckOut = await httpRequest(port, 'PUT', '/api/bookings/1', {
        token: freshAdminToken,
        body: { check_out: '2026-06-24' },
      });
      assert.strictEqual(badCheckOut.status, 422);

      const badGuests = await httpRequest(port, 'PUT', '/api/bookings/1', {
        token: freshAdminToken,
        body: { guest_count: 2 },
      });
      assert.strictEqual(badGuests.status, 422);

      const okNotes = await httpRequest(port, 'PUT', '/api/bookings/1', {
        token: freshAdminToken,
        body: { notes: 'Guest checked out smoothly - archive note updated' },
      });
      assert.strictEqual(okNotes.status, 200);
      assert.strictEqual(okNotes.body.data.check_in, '2026-06-21');
      assert.strictEqual(okNotes.body.data.check_out, '2026-06-23');
    });

    await checkAsync('GET /api/users returns accurate real PostgreSQL bookings_count and orders_count with zero join duplication', async () => {
      // Place a second food order for Amelia (user 4) on her active Room 3 stay
      const secondOrder = await httpRequest(port, 'POST', '/api/food/orders', {
        token: ameliaToken,
        body: {
          room_number: 'Room 3',
          room_name: 'Uva Valley View Room — Room 3',
          items: [{ item_id: 2, quantity: 1 }],
        },
      });
      assert.strictEqual(secondOrder.status, 201);

      const [expectedBookingsRes, expectedOrdersRes] = await Promise.all([
        db.query('SELECT COUNT(*)::int AS cnt FROM bookings WHERE user_id = 4'),
        db.query('SELECT COUNT(*)::int AS cnt FROM orders WHERE customer_id = 4'),
      ]);
      const expectedBookings = expectedBookingsRes.rows[0].cnt;
      const expectedOrders = expectedOrdersRes.rows[0].cnt;
      assert.ok(expectedBookings >= 2, `Expected >=2 bookings for user 4, got ${expectedBookings}`);
      assert.ok(expectedOrders >= 2, `Expected >=2 orders for user 4, got ${expectedOrders}`);

      const guestsRes = await httpRequest(port, 'GET', '/api/users?role=guest', { token: freshAdminToken });
      assert.strictEqual(guestsRes.status, 200);
      const ameliaMatches = guestsRes.body.data.filter((u) => u.id === 4);
      assert.strictEqual(ameliaMatches.length, 1, 'User 4 must appear strictly once (no join row duplication)');
      assert.strictEqual(ameliaMatches[0].bookings_count, expectedBookings);
      assert.strictEqual(ameliaMatches[0].orders_count, expectedOrders);

      const singleRes = await httpRequest(port, 'GET', '/api/users/4', { token: freshAdminToken });
      assert.strictEqual(singleRes.status, 200);
      assert.strictEqual(singleRes.body.data.bookings_count, expectedBookings);
      assert.strictEqual(singleRes.body.data.orders_count, expectedOrders);
    });

    await checkAsync('Admin-created staff passwords enforce uppercase + digit policy and dev_seed re-run preserves booking_reference_seq', async () => {
      const noUpper = await httpRequest(port, 'POST', '/api/users', {
        token: freshAdminToken,
        body: { name: 'Weak Lower', email: 'weaklower@tenzal.com', password: 'alllowercase1', role: 'staff' },
      });
      assert.strictEqual(noUpper.status, 400);

      const noDigit = await httpRequest(port, 'POST', '/api/users', {
        token: freshAdminToken,
        body: { name: 'Weak NoDigit', email: 'weaknodigit@tenzal.com', password: 'NoDigitsHere', role: 'staff' },
      });
      assert.strictEqual(noDigit.status, 400);

      const strongStaff = await httpRequest(port, 'POST', '/api/users', {
        token: freshAdminToken,
        body: { name: 'Strong Staff', email: `strongstaff_${Date.now()}@tenzal.com`, password: 'StrongStaff9!', role: 'staff' },
      });
      assert.strictEqual(strongStaff.status, 201);

      // Advance booking_reference_seq well past seeded bookings, then re-run dev_seed.sql -> sequence must NOT drop
      const beforeSeq = Number((await db.query('SELECT last_value FROM booking_reference_seq')).rows[0].last_value);
      const bumpedTarget = beforeSeq + 25;
      await db.query("SELECT setval('booking_reference_seq', $1, TRUE)", [bumpedTarget]);

      const devSeedSql = fs.readFileSync(
        path.resolve(__dirname, '../database/seeds/dev_seed.sql'),
        'utf8'
      );
      await db.query(devSeedSql);

      const afterSeq = Number((await db.query('SELECT last_value FROM booking_reference_seq')).rows[0].last_value);
      assert.strictEqual(
        afterSeq,
        bumpedTarget,
        `Re-running dev_seed.sql lowered booking_reference_seq from ${bumpedTarget} to ${afterSeq}`
      );
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await db.end().catch(() => {});
  }

  console.log('\n===================================================================');
  console.log(` PHASE 1 POSTGRESQL SUITE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('===================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(async (err) => {
  console.error('Fatal error in verifyPhase1Backend:', err);
  await db.end().catch(() => {});
  process.exit(1);
});
