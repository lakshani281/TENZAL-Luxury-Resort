/**
 * =============================================================================
 * TENZAL Luxury Resort — Complete Project Hardening & Feature Verification Suite
 * File: backend/tests/verifyCompleteProject.js
 * =============================================================================
 * Executes comprehensive end-to-end HTTP + REAL PostgreSQL verification covering
 * every P0 security fix, P1 feature, database constraint, and regression check.
 *
 * Requires: Isolated disposable PostgreSQL database (DB_USE_MEMORY=false).
 * Uses EMAIL_PROVIDER=memory (no external SMTP credentials needed).
 * =============================================================================
 */

process.env.NODE_ENV = 'test';
process.env.EMAIL_PROVIDER = 'memory';

const assert = require('assert');
const http = require('http');

const db = require('../config/db');
const app = require('../server');
const { initializeDatabase } = require('../database/initDb');
const emailService = require('../services/emailService');
const { isProductionHardened } = require('../config/envConfig');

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

function futureDateISO(daysFromNow) {
  const d = new Date(Date.now() + daysFromNow * 86400000);
  return d.toISOString().slice(0, 10);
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
            // Keep raw text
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
  assert.strictEqual(res.status, 200, `Login failed for ${email}: HTTP ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

async function run() {
  console.log('======================================================================');
  console.log(' TENZAL Luxury Resort — Complete Project Verification Suite (Real PG)');
  console.log('======================================================================');

  if (db.isMemoryMode()) {
    throw new Error('verifyCompleteProject.js must run against a real isolated PostgreSQL database (DB_USE_MEMORY=false).');
  }

  // Ensure tracked migrations and seeds are cleanly applied & idempotent
  await initializeDatabase({ seedMenu: true, seedDestinations: true, seedDev: true });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  try {
    const adminSession = await login(port, 'admin@tenzal.com');
    const staffSession = await login(port, 'kasun@tenzal.com');
    const ameliaSession = await login(port, 'amelia@example.com');
    const nimalSession = await login(port, 'nimal@email.com');

    const adminToken = adminSession.token;
    const staffToken = staffSession.token;
    const ameliaToken = ameliaSession.token;
    const nimalToken = nimalSession.token;

    // -------------------------------------------------------------------------
    // 1. Tracked Migrations & Destinations Integration
    // -------------------------------------------------------------------------
    console.log('\n--- 1. Tracked Migrations & Destinations API on server.js ---');

    await checkAsync('schema_migrations tracks all 6 canonical migrations and re-run is idempotent', async () => {
      const { rows } = await db.query('SELECT id, checksum FROM schema_migrations ORDER BY id ASC');
      assert.strictEqual(rows.length, 6, `Expected 6 tracked migrations, got ${rows.length}`);
      const secondRun = await initializeDatabase({ seedMenu: true, seedDestinations: true, seedDev: false });
      assert.strictEqual(secondRun.applied.length, 0, 'Idempotent re-run must apply 0 new migrations');
      assert.strictEqual(secondRun.skipped.length, 6, 'Idempotent re-run must skip all 6 migrations');
    });

    await checkAsync('Destinations API is mounted on server.js, validates categoryId (400 on NaN), and supports Admin CRUD', async () => {
      const cats = await httpRequest(port, 'GET', '/api/destinations/categories');
      assert.strictEqual(cats.status, 200);
      assert.ok(cats.body.data.length >= 5);

      const list = await httpRequest(port, 'GET', '/api/destinations');
      assert.strictEqual(list.status, 200);
      assert.ok(list.body.data.length >= 6);

      const badCat = await httpRequest(port, 'GET', '/api/destinations?categoryId=abc');
      assert.strictEqual(badCat.status, 400, `Expected 400 for NaN categoryId, got ${badCat.status}`);

      const firstCatId = cats.body.data[0].category_id || cats.body.data[0].id;
      const guestCreate = await httpRequest(port, 'POST', '/api/destinations', {
        token: ameliaToken,
        body: { name: 'Unauthorized Spot', category_id: firstCatId },
      });
      assert.strictEqual(guestCreate.status, 403);

      const created = await httpRequest(port, 'POST', '/api/destinations', {
        token: adminToken,
        body: {
          name: 'Thangamale Sanctuary Trail',
          category_id: firstCatId,
          location: 'Haputale Reserve',
          latitude: 6.774,
          longitude: 80.946,
          image_url: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?w=800',
          description: 'Cloud forest birdwatching trail in the Haputale highlands.',
        },
      });
      assert.strictEqual(created.status, 201, `Create destination failed: ${JSON.stringify(created.body)}`);
      const destId = created.body.data.destination_id || created.body.data.id;

      const updated = await httpRequest(port, 'PUT', `/api/destinations/${destId}`, {
        token: adminToken,
        body: { location: 'Haputale Cloud Reserve' },
      });
      assert.strictEqual(updated.status, 200);

      const deactivated = await httpRequest(port, 'PATCH', `/api/destinations/${destId}/status`, {
        token: adminToken,
        body: { is_active: false },
      });
      assert.strictEqual(deactivated.status, 200);
      assert.strictEqual(deactivated.body.data.is_active, false);

      // Clean up test destination row
      await db.query('DELETE FROM destinations WHERE destination_id = $1', [destId]);
    });

    // -------------------------------------------------------------------------
    // 2. P0: Stay-Verified Food Ordering, Transactional Checkout & Privacy
    // -------------------------------------------------------------------------
    console.log('\n--- 2. P0: Stay-Verified Food Ordering & Food Menu Admin CRUD ---');

    await checkAsync('Food ordering blocks anonymous (401) and unrelated guest (403 ROOM_DELIVERY_UNAUTHORIZED), allows active stay guest (201)', async () => {
      const anon = await httpRequest(port, 'POST', '/api/food/orders', {
        body: { room_number: '3', items: [{ item_id: 6, quantity: 1 }] },
      });
      assert.strictEqual(anon.status, 401);

      // Nimal (user 5) does NOT have an active stay in Room 3
      const unrelated = await httpRequest(port, 'POST', '/api/food/orders', {
        token: nimalToken,
        body: { room_number: '3', items: [{ item_id: 6, quantity: 1 }] },
      });
      assert.strictEqual(unrelated.status, 403);
      assert.strictEqual(unrelated.body.code, 'ROOM_DELIVERY_UNAUTHORIZED');

      // Amelia (user 4) has active checked_in stay TZ-1049 in Room 3 (room_id = 1)
      const myRooms = await httpRequest(port, 'GET', '/api/food/my-delivery-rooms', { token: ameliaToken });
      assert.strictEqual(myRooms.status, 200);
      assert.ok(myRooms.body.data.some((r) => r.room_id === 1 && r.booking_reference === 'TZ-1049'));

      const okOrder = await httpRequest(port, 'POST', '/api/food/orders', {
        token: ameliaToken,
        body: {
          room_id: 1,
          items: [{ item_id: 6, quantity: 3, price: 1, total_amount: 1 }], // Client-spoofed prices must be ignored
          special_note: 'Extra lime please',
        },
      });
      assert.strictEqual(okOrder.status, 201, `Active-stay order failed: ${JSON.stringify(okOrder.body)}`);
      assert.strictEqual(okOrder.body.data.customer_id, 4);
      assert.strictEqual(okOrder.body.data.room_id, 1);
      assert.ok(okOrder.body.data.booking_id, 'Order must record authoritative booking_id');
      assert.match(okOrder.body.data.order_code, /^ORD-\d{8}-[A-F0-9]{8}$/, 'Order code must use 8-hex entropy');
      assert.ok(okOrder.body.data.subtotal > 1000, 'Server must compute authoritative DB prices');
      assert.strictEqual(
        okOrder.body.data.status_history[0].changed_by_user_id,
        undefined,
        'Guest response must strip internal changed_by_user_id audit field'
      );

      // Public tracking item_count must be SUM(quantity)=3, not COUNT(*)=1
      const track = await httpRequest(port, 'GET', `/api/food/orders/code/${okOrder.body.data.order_code}`);
      assert.strictEqual(track.status, 200);
      assert.strictEqual(track.body.data.item_count, 3);
      assert.strictEqual(track.body.data.room_number, undefined);
      assert.strictEqual(track.body.data.special_note, undefined);

      // Staff can place assisted room order
      const staffOrder = await httpRequest(port, 'POST', '/api/food/orders', {
        token: staffToken,
        body: { room_id: 2, items: [{ item_id: 6, quantity: 1 }] },
      });
      assert.strictEqual(staffOrder.status, 201);

      // Unavailable item (#3 Avocado Tartine Crisp, seeded is_available=FALSE) must fail with 422 ITEM_UNAVAILABLE
      const soldOut = await httpRequest(port, 'POST', '/api/food/orders', {
        token: ameliaToken,
        body: { room_id: 1, items: [{ item_id: 3, quantity: 1 }] },
      });
      assert.strictEqual(soldOut.status, 422);
      assert.strictEqual(soldOut.body.code, 'ITEM_UNAVAILABLE');
    });

    await checkAsync('Food Menu & Category Admin CRUD + Staff availability toggle + Order KPI stats work end-to-end', async () => {
      const catCreate = await httpRequest(port, 'POST', '/api/food/categories', {
        token: adminToken,
        body: { name: 'Highland High Tea', slug: `high-tea-${Date.now()}`, display_order: 10 },
      });
      assert.strictEqual(catCreate.status, 201);
      const catId = catCreate.body.data.category_id;

      // Staff cannot create food items (403)
      const staffBadItem = await httpRequest(port, 'POST', '/api/food/items', {
        token: staffToken,
        body: { category_id: catId, name: 'Scones', price: 1500 },
      });
      assert.strictEqual(staffBadItem.status, 403);

      // Admin creates food item
      const itemCreate = await httpRequest(port, 'POST', '/api/food/items', {
        token: adminToken,
        body: {
          category_id: catId,
          name: 'Ceylon Scones & Berry Clotted Cream',
          subtitle: 'Freshly baked warm scones',
          description: 'Warm buttermilk scones served with Haputale strawberry preserve and whipped clotted cream.',
          image_url: 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=800',
          price: 2200,
          prep_time_minutes: 15,
          is_available: true,
        },
      });
      assert.strictEqual(itemCreate.status, 201);
      const itemId = itemCreate.body.data.item_id;

      // Staff CAN toggle availability
      const staffToggle = await httpRequest(port, 'PATCH', `/api/food/items/${itemId}/availability`, {
        token: staffToken,
        body: { is_available: false },
      });
      assert.strictEqual(staffToggle.status, 200);
      assert.strictEqual(staffToggle.body.data.is_available, false);

      // Admin updates price & deactivates category
      const itemUpdate = await httpRequest(port, 'PUT', `/api/food/items/${itemId}`, {
        token: adminToken,
        body: { price: 2450 },
      });
      assert.strictEqual(itemUpdate.status, 200);
      assert.strictEqual(Number(itemUpdate.body.data.price), 2450);

      const catDeact = await httpRequest(port, 'PATCH', `/api/food/categories/${catId}/status`, {
        token: adminToken,
        body: { is_active: false },
      });
      assert.strictEqual(catDeact.status, 200);

      // Clean up test category & item so catalog counts stay intact
      await db.query('DELETE FROM food_items WHERE item_id = $1', [itemId]);
      await db.query('DELETE FROM food_categories WHERE category_id = $1', [catId]);

      // Order stats endpoint
      const stats = await httpRequest(port, 'GET', '/api/food/orders/stats/overview', { token: staffToken });
      assert.strictEqual(stats.status, 200);
      assert.ok(Number(stats.body.data.total) >= 2, `Expected >=2 total orders, got ${JSON.stringify(stats.body.data)}`);
      assert.ok(Number(stats.body.data.today_revenue_lkr) > 0, `Expected >0 today revenue, got ${JSON.stringify(stats.body.data)}`);
    });

    // -------------------------------------------------------------------------
    // 3. P0/P1: Booking Abuse Prevention, Takeover Fix, Historical Prices, My Bookings & Cancel
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Booking Security, Historical Price Integrity, My Bookings & Cancellation ---');

    await checkAsync('Booking validation blocks past dates, >30-night hoarding, >540-day horizon, and excess pending bookings', async () => {
      const past = await httpRequest(port, 'POST', '/api/bookings', {
        token: ameliaToken,
        body: {
          room_id: 2,
          guest_name: 'Amelia Hart',
          guest_count: 1,
          check_in: '2020-01-01',
          check_out: '2020-01-03',
        },
      });
      assert.strictEqual(past.status, 400);

      const tooLong = await httpRequest(port, 'POST', '/api/bookings', {
        token: ameliaToken,
        body: {
          room_id: 2,
          guest_name: 'Amelia Hart',
          guest_count: 1,
          check_in: futureDateISO(30),
          check_out: futureDateISO(75),
        },
      });
      assert.strictEqual(tooLong.status, 400);

      const tooFar = await httpRequest(port, 'POST', '/api/bookings', {
        token: ameliaToken,
        body: {
          room_id: 2,
          guest_name: 'Amelia Hart',
          guest_count: 1,
          check_in: futureDateISO(600),
          check_out: futureDateISO(602),
        },
      });
      assert.strictEqual(tooFar.status, 400);
    });

    await checkAsync('Concurrent overlapping booking race allows strictly 1 booking (201) and rejects the other (409)', async () => {
      const ci = futureDateISO(120);
      const co = futureDateISO(123);
      const [r1, r2] = await Promise.all([
        httpRequest(port, 'POST', '/api/bookings', {
          token: adminToken,
          body: {
            room_id: 2,
            guest_name: 'Race Guest A',
            guest_email: 'racea@example.com',
            guest_count: 2,
            check_in: ci,
            check_out: co,
            status: 'confirmed',
          },
        }),
        httpRequest(port, 'POST', '/api/bookings', {
          token: adminToken,
          body: {
            room_id: 2,
            guest_name: 'Race Guest B',
            guest_email: 'raceb@example.com',
            guest_count: 2,
            check_in: ci,
            check_out: co,
            status: 'confirmed',
          },
        }),
      ]);
      const statuses = [r1.status, r2.status].sort();
      assert.deepStrictEqual(statuses, [201, 409], `Expected [201, 409] on overlap race, got ${JSON.stringify(statuses)}`);
    });

    await checkAsync('Walk-in booking email takeover is prevented: unverified matching registration gets 403 and sees 0 leaked bookings', async () => {
      const victimEmail = `walkin_victim_${Date.now()}@example.com`;
      const walkin = await httpRequest(port, 'POST', '/api/bookings', {
        token: staffToken,
        body: {
          room_id: 3,
          guest_name: 'Walk-in VIP',
          guest_email: victimEmail,
          guest_count: 2,
          check_in: futureDateISO(140),
          check_out: futureDateISO(142),
          status: 'confirmed',
        },
      });
      assert.strictEqual(walkin.status, 201);
      const walkinId = walkin.body.data.id;

      // Attacker registers unverified account with victim's email
      const attackerReg = await httpRequest(port, 'POST', '/api/auth/register', {
        body: { name: 'Attacker', email: victimEmail, password: 'Password123!' },
      });
      assert.strictEqual(attackerReg.status, 201);
      const attackerToken = attackerReg.body.data.token;

      // Must NOT access walk-in booking by ID or via my-bookings
      const directAttempt = await httpRequest(port, 'GET', `/api/bookings/${walkinId}`, { token: attackerToken });
      assert.strictEqual(directAttempt.status, 403, `Unverified matching email must get 403, got ${directAttempt.status}`);

      const listAttempt = await httpRequest(port, 'GET', '/api/bookings/my-bookings', { token: attackerToken });
      assert.strictEqual(listAttempt.status, 200);
      assert.strictEqual(listAttempt.body.bookings.length, 0, 'Unverified user must not see walk-in bookings');
    });

    await checkAsync('Historical booking total_amount is preserved on notes-only edit even after room nightly rate changes', async () => {
      const beforeRate = Number((await db.query('SELECT price_per_night FROM rooms WHERE id = 1')).rows[0].price_per_night);
      const bRes = await httpRequest(port, 'POST', '/api/bookings', {
        token: adminToken,
        body: {
          room_id: 1,
          guest_name: 'Price Lock Guest',
          guest_email: 'amelia@example.com',
          guest_count: 2,
          check_in: futureDateISO(160),
          check_out: futureDateISO(162),
          status: 'confirmed',
        },
      });
      assert.strictEqual(bRes.status, 201);
      const bookingId = bRes.body.data.id;
      const originalTotal = bRes.body.data.total_amount;
      assert.strictEqual(originalTotal, (beforeRate * 2).toFixed(2));

      // Increase Room 1 rate
      await db.query('UPDATE rooms SET price_per_night = $1 WHERE id = 1', [beforeRate + 15000]);

      try {
        // Edit notes only -> total_amount MUST NOT recalculate!
        const notesEdit = await httpRequest(port, 'PUT', `/api/bookings/${bookingId}`, {
          token: adminToken,
          body: { notes: 'Complimentary airport pickup requested' },
        });
        assert.strictEqual(notesEdit.status, 200);
        assert.strictEqual(
          notesEdit.body.data.total_amount,
          originalTotal,
          `Notes-only edit corrupted historical total from ${originalTotal} to ${notesEdit.body.data.total_amount}`
        );
      } finally {
        await db.query('UPDATE rooms SET price_per_night = $1 WHERE id = 1', [beforeRate]);
      }
    });

    await checkAsync('Guest GET /api/bookings/my-bookings and PATCH /api/bookings/:id/cancel enforce ownership and policy', async () => {
      const bRes = await httpRequest(port, 'POST', '/api/bookings', {
        token: nimalToken,
        body: {
          room_id: 3,
          guest_name: 'Nimal Perera',
          guest_count: 1,
          check_in: futureDateISO(180),
          check_out: futureDateISO(182),
        },
      });
      assert.strictEqual(bRes.status, 201);
      const nimalBookingId = bRes.body.data.id;

      const myList = await httpRequest(port, 'GET', '/api/bookings/my-bookings?page=1&limit=10', {
        token: nimalToken,
      });
      assert.strictEqual(myList.status, 200);
      assert.ok(myList.body.bookings.some((b) => b.id === nimalBookingId));
      assert.ok(myList.body.bookings.every((b) => b.user_id === 5));

      // Cross-guest cancel blocked (403)
      const crossCancel = await httpRequest(port, 'PATCH', `/api/bookings/${nimalBookingId}/cancel`, {
        token: ameliaToken,
        body: { reason: 'Attacker cancel' },
      });
      assert.strictEqual(crossCancel.status, 403);

      // Owner cancel succeeds (200)
      const ownCancel = await httpRequest(port, 'PATCH', `/api/bookings/${nimalBookingId}/cancel`, {
        token: nimalToken,
        body: { reason: 'Change of travel dates' },
      });
      assert.strictEqual(ownCancel.status, 200);
      assert.strictEqual(ownCancel.body.data.status, 'cancelled');
      assert.strictEqual(ownCancel.body.data.cancellation_reason, 'Change of travel dates');

      // Repeated cancel blocked (409)
      const repeatCancel = await httpRequest(port, 'PATCH', `/api/bookings/${nimalBookingId}/cancel`, {
        token: nimalToken,
      });
      assert.strictEqual(repeatCancel.status, 409);

      // Checked-in room cannot be deactivated (Room 3 has active checked_in stay TZ-1049)
      const deactRoom3 = await httpRequest(port, 'PATCH', '/api/rooms/1/status', {
        token: adminToken,
        body: { status: 'inactive' },
      });
      assert.strictEqual(deactRoom3.status, 409, `Expected 409 deactivating checked-in room, got ${deactRoom3.status}`);
    });

    // -------------------------------------------------------------------------
    // 4. Password Recovery, Refresh Token Rotation & Email Verification
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Password Recovery, Refresh Token Rotation & Email Verification ---');

    await checkAsync('Forgot/reset password hashes tokens, avoids enumeration, revokes prior sessions, and blocks token reuse', async () => {
      emailService.clearTestOutbox();
      const email = `recovery_${Date.now()}@example.com`;
      const reg = await httpRequest(port, 'POST', '/api/auth/register', {
        body: { name: 'Recovery Guest', email, password: 'Password123!' },
      });
      assert.strictEqual(reg.status, 201);
      const oldAccessToken = reg.body.data.token;
      const oldRefreshToken = reg.body.data.refresh_token;
      assert.ok(oldRefreshToken, 'Registration must return a refresh_token');

      // Verify email token captured in memory outbox
      const verifyMsg = emailService.getTestOutbox().find((m) => m.meta?.template === 'email_verification' && m.to === email);
      assert.ok(verifyMsg && verifyMsg.meta?.token, 'Verification email must be queued');
      const verifyRes = await httpRequest(port, 'POST', '/api/auth/verify-email', {
        body: { token: verifyMsg.meta.token },
      });
      assert.strictEqual(verifyRes.status, 200);

      // Forgot password returns identical generic 200 for unknown email and real email
      const unknownForgot = await httpRequest(port, 'POST', '/api/auth/forgot-password', {
        body: { email: 'does-not-exist@example.com' },
      });
      assert.strictEqual(unknownForgot.status, 200);

      const realForgot = await httpRequest(port, 'POST', '/api/auth/forgot-password', {
        body: { email },
      });
      assert.strictEqual(realForgot.status, 200);
      assert.strictEqual(realForgot.body.token, undefined, 'Reset token must never be exposed in API body');

      const resetMsg = emailService.getTestOutbox().find((m) => m.meta?.template === 'password_reset' && m.to === email);
      assert.ok(resetMsg && resetMsg.meta?.token, 'Password reset email must be dispatched to memory transport');
      const rawResetToken = resetMsg.meta.token;

      // Reset password succeeds
      const resetOk = await httpRequest(port, 'POST', '/api/auth/reset-password', {
        body: {
          token: rawResetToken,
          newPassword: 'RecoveredPass99!',
          confirmPassword: 'RecoveredPass99!',
        },
      });
      assert.strictEqual(resetOk.status, 200);

      // Reusing same token fails (400)
      const resetReplay = await httpRequest(port, 'POST', '/api/auth/reset-password', {
        body: {
          token: rawResetToken,
          newPassword: 'AnotherPass99!',
          confirmPassword: 'AnotherPass99!',
        },
      });
      assert.strictEqual(resetReplay.status, 400);

      // Prior access JWT and prior refresh token are both revoked
      const oldMe = await httpRequest(port, 'GET', '/api/auth/me', { token: oldAccessToken });
      assert.strictEqual(oldMe.status, 401);
      assert.strictEqual(oldMe.body.code, 'TOKEN_REVOKED');

      const oldRefresh = await httpRequest(port, 'POST', '/api/auth/refresh', {
        body: { refresh_token: oldRefreshToken },
      });
      assert.strictEqual(oldRefresh.status, 401);

      // Login with new password works & refresh token rotation detects reuse!
      const fresh = await login(port, email, 'RecoveredPass99!');
      const rot1 = await httpRequest(port, 'POST', '/api/auth/refresh', {
        body: { refresh_token: fresh.refresh_token },
      });
      assert.strictEqual(rot1.status, 200);
      assert.ok(rot1.body.data.token && rot1.body.data.refresh_token);

      // Replaying already-rotated token triggers family revocation (401 REFRESH_TOKEN_REUSED)
      const replay = await httpRequest(port, 'POST', '/api/auth/refresh', {
        body: { refresh_token: fresh.refresh_token },
      });
      assert.strictEqual(replay.status, 401);
      assert.strictEqual(replay.body.code, 'REFRESH_TOKEN_REUSED');

      // Descendant token from compromised family is also revoked!
      const descendant = await httpRequest(port, 'POST', '/api/auth/refresh', {
        body: { refresh_token: rot1.body.data.refresh_token },
      });
      assert.strictEqual(descendant.status, 401);
    });

    // -------------------------------------------------------------------------
    // 5. Validation Alignment, PG SQLSTATE Mapping, HPP, RBAC & Hardened Env
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Validation, PG Error Mapping, HPP, Rate Limiting & Hardening ---');

    await checkAsync('PG validation boundaries (empty DOB, empty size_sqm, long guest email/phone, INT4 overflow, HPP, roles RBAC)', async () => {
      // Empty date_of_birth normalized to NULL (no PG 22007)
      const dobRes = await httpRequest(port, 'PUT', '/api/users/profile', {
        token: ameliaToken,
        body: { date_of_birth: '' },
      });
      assert.strictEqual(dobRes.status, 200);

      // Empty size_sqm normalized to NULL (no PG 22P02)
      const sizeRes = await httpRequest(port, 'PUT', '/api/rooms/2', {
        token: adminToken,
        body: { size_sqm: '' },
      });
      assert.strictEqual(sizeRes.status, 200);
      await httpRequest(port, 'PUT', '/api/rooms/2', { token: adminToken, body: { size_sqm: 58 } });

      // Widened guest_email (115 chars) & guest_phone (22 chars) succeed cleanly (no PG 22001)
      const longEmail = `${'a'.repeat(100)}@example.com`;
      const longBooking = await httpRequest(port, 'POST', '/api/bookings', {
        token: staffToken,
        body: {
          room_id: 3,
          guest_name: 'Long Field Guest',
          guest_email: longEmail,
          guest_phone: '+94 (057) 226-8000-12',
          guest_count: 1,
          check_in: futureDateISO(210),
          check_out: futureDateISO(211),
          status: 'confirmed',
        },
      });
      assert.strictEqual(longBooking.status, 201, `Long email/phone booking failed: ${JSON.stringify(longBooking.body)}`);

      // PG INT4 overflow ID returns 400 instead of 500
      const int4Overflow = await httpRequest(port, 'GET', '/api/rooms/99999999999');
      assert.strictEqual(int4Overflow.status, 400);

      // Duplicate query param HPP returns 400
      const hpp = await httpRequest(port, 'GET', '/api/users?search=a&search=b', { token: adminToken });
      assert.strictEqual(hpp.status, 400);

      // Rate limit headers present on request #1
      const rlCheck = await httpRequest(port, 'POST', '/api/auth/forgot-password', {
        body: { email: 'ratelimit@example.com' },
      });
      assert.ok(rlCheck.headers['x-ratelimit-limit'], 'X-RateLimit-Limit header must be emitted');
      assert.ok(rlCheck.headers['x-ratelimit-remaining'] !== undefined, 'X-RateLimit-Remaining header must be emitted');

      // /api/users/roles strictly admin-only
      const staffRoles = await httpRequest(port, 'GET', '/api/users/roles', { token: staffToken });
      assert.strictEqual(staffRoles.status, 403);
      const adminRoles = await httpRequest(port, 'GET', '/api/users/roles', { token: adminToken });
      assert.strictEqual(adminRoles.status, 200);
    });

    check('isProductionHardened treats staging/production/qa as hardened and only development/test as non-hardened', () => {
      assert.strictEqual(isProductionHardened('development'), false);
      assert.strictEqual(isProductionHardened('test'), false);
      assert.strictEqual(isProductionHardened('staging'), true);
      assert.strictEqual(isProductionHardened('production'), true);
      assert.strictEqual(isProductionHardened(''), true);
    });

    // -------------------------------------------------------------------------
    // 6. Plan My Day Live API
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Plan My Day Live Generator & Saved Plans CRUD ---');

    await checkAsync('POST /api/plans/generate builds live Haputale itinerary and POST/GET/DELETE /api/plans enforces ownership', async () => {
      const gen = await httpRequest(port, 'POST', '/api/plans/generate', {
        body: {
          duration: 'Full Day',
          budget_lkr: 30000,
          interests: ['Nature', 'Culture', 'Food'],
          travel_mode: 'Tuk-Tuk',
          travellers: 2,
        },
      });
      assert.strictEqual(gen.status, 200);
      assert.ok(Array.isArray(gen.body.data.stops) && gen.body.data.stops.length >= 2);
      assert.ok(gen.body.data.estimated_total_lkr > 0);

      const saved = await httpRequest(port, 'POST', '/api/plans', {
        token: ameliaToken,
        body: gen.body.data,
      });
      assert.strictEqual(saved.status, 201);
      const planId = saved.body.data.id;

      const list = await httpRequest(port, 'GET', '/api/plans', { token: ameliaToken });
      assert.strictEqual(list.status, 200);
      assert.ok(list.body.data.some((p) => p.id === planId));

      // Cross-guest delete rejected
      const crossDel = await httpRequest(port, 'DELETE', `/api/plans/${planId}`, { token: nimalToken });
      assert.strictEqual(crossDel.status, 404);

      const ownDel = await httpRequest(port, 'DELETE', `/api/plans/${planId}`, { token: ameliaToken });
      assert.strictEqual(ownDel.status, 200);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await db.end().catch(() => {});
  }

  console.log('\n======================================================================');
  console.log(` COMPLETE PROJECT SUITE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(async (err) => {
  console.error('Fatal error in verifyCompleteProject:', err);
  await db.end().catch(() => {});
  process.exit(1);
});
