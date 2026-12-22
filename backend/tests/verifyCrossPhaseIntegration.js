/**
 * Cross-Phase Integration Verification Suite (P1-02 through P1-06)
 *
 * Executes end-to-end HTTP + REAL PostgreSQL verification across:
 *   - Web Admin KPI endpoints (/api/rooms/stats/overview, /api/bookings/stats/overview)
 *   - Web Admin Room Availability contract (/api/rooms/:id/availability -> is_available + conflicting_bookings)
 *   - Web Admin Role Matrix (Admin vs Staff access to Customers, StaffRoles, ResortContent, Settings APIs)
 *   - About Us empty-table create/update persistence & draft/published isolation (/api/about & /api/about/manage)
 *   - Mobile Guest Profile Editing persistence (/api/users/profile -> /api/auth/me)
 *   - Cross-module JWT revocation across Auth, Profile, Bookings, and Food Orders
 */

const assert = require('assert');
const http = require('http');

const db = require('../config/db');
const app = require('../server');
const { initializeDatabase } = require('../database/initDb');

let passed = 0;
let failed = 0;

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

function httpRequest(port, method, reqPath, { token = null, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload = null;
    if (body !== null) {
      payload = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method, headers },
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
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function login(port, email, password = 'Password123!') {
  const res = await httpRequest(port, 'POST', '/api/auth/login', { body: { email, password } });
  assert.strictEqual(res.status, 200, `Expected 200 login for ${email}, got ${res.status}`);
  return res.body.data.token;
}

async function run() {
  console.log('===================================================================');
  console.log(' TENZAL Luxury Resort - Cross-Phase Integration Suite (Real PG)');
  console.log('===================================================================');

  if (db.isMemoryMode()) {
    throw new Error('verifyCrossPhaseIntegration.js must run against a real disposable PostgreSQL database.');
  }

  await initializeDatabase({ seedMenu: true, seedDev: true });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  try {
    const adminToken = await login(port, 'admin@tenzal.com');
    const staffToken = await login(port, 'kasun@tenzal.com');
    const guestToken = await login(port, 'amelia@example.com');

    console.log('\n--- 1. Web Admin KPI & Room Availability Live Contracts ---');

    await checkAsync('Dashboard KPI endpoints return exact fields consumed by OverviewPage.jsx', async () => {
      const roomStats = await httpRequest(port, 'GET', '/api/rooms/stats/overview', { token: staffToken });
      assert.strictEqual(roomStats.status, 200);
      assert.strictEqual(roomStats.body.data.total_rooms, 3);
      assert.strictEqual(roomStats.body.data.active_rooms, 3);
      assert.strictEqual(typeof roomStats.body.data.maintenance_rooms, 'number');

      const bookingStats = await httpRequest(port, 'GET', '/api/bookings/stats/overview', { token: staffToken });
      assert.strictEqual(bookingStats.status, 200);
      assert.ok(bookingStats.body.data.total_bookings >= 5, `Expected >=5 bookings, got ${bookingStats.body.data.total_bookings}`);
      assert.ok(bookingStats.body.data.confirmed_bookings >= 2);
      assert.ok(bookingStats.body.data.pending_bookings >= 1);
      assert.ok(bookingStats.body.data.checked_in_bookings >= 1);
    });

    await checkAsync('Room availability endpoint returns is_available boolean and PII-free conflicting_bookings', async () => {
      const busy = await httpRequest(
        port,
        'GET',
        '/api/rooms/1/availability?checkIn=2026-06-21&checkOut=2026-06-23'
      );
      assert.strictEqual(busy.status, 200);
      assert.strictEqual(busy.body.data.is_available, false);
      assert.ok(busy.body.data.conflicting_bookings.length > 0);
      assert.strictEqual(busy.body.data.conflicting_bookings[0].guest_name, undefined);

      const free = await httpRequest(
        port,
        'GET',
        '/api/rooms/1/availability?checkIn=2028-04-10&checkOut=2028-04-12'
      );
      assert.strictEqual(free.status, 200);
      assert.strictEqual(free.body.data.is_available, true);
      assert.strictEqual(free.body.data.conflicting_bookings.length, 0);
    });

    console.log('\n--- 2. Web Admin Role Enforcement & About Empty-Table Upsert ---');

    await checkAsync('Admin-only Web Admin APIs allow admin (200) and reject staff (403)', async () => {
      for (const endpoint of ['/api/users?role=guest', '/api/users', '/api/about/manage']) {
        const aRes = await httpRequest(port, 'GET', endpoint, { token: adminToken });
        const sRes = await httpRequest(port, 'GET', endpoint, { token: staffToken });
        assert.strictEqual(aRes.status, 200, `Admin expected 200 on ${endpoint}`);
        assert.strictEqual(sRes.status, 403, `Staff expected 403 on ${endpoint}`);
      }
      // Staff can access their own profile (SettingsPage My Account)
      const staffProfile = await httpRequest(port, 'GET', '/api/users/profile', { token: staffToken });
      assert.strictEqual(staffProfile.status, 200);
    });

    await checkAsync('PUT /api/about safely inserts into an empty about_content table and preserves draft/published isolation', async () => {
      await db.query('DELETE FROM about_content');

      const draftSave = await httpRequest(port, 'PUT', '/api/about', {
        token: adminToken,
        body: {
          title: 'Haputale Highland Retreat',
          intro: 'Private tea-estate sanctuary.',
          content: 'Internal draft awaiting GM approval.',
          status: 'draft',
        },
      });
      assert.strictEqual(draftSave.status, 200);
      assert.strictEqual(draftSave.body.data.status, 'draft');

      const manageView = await httpRequest(port, 'GET', '/api/about/manage', { token: adminToken });
      assert.strictEqual(manageView.status, 200);
      assert.strictEqual(manageView.body.data.title, 'Haputale Highland Retreat');
      assert.strictEqual(manageView.body.data.status, 'draft');

      const publicWhileDraft = await httpRequest(port, 'GET', '/api/about');
      assert.strictEqual(publicWhileDraft.status, 200);
      assert.ok(!String(publicWhileDraft.body.data.content).includes('Internal draft awaiting GM approval'));

      const publishSave = await httpRequest(port, 'PUT', '/api/about', {
        token: adminToken,
        body: {
          title: 'Haputale Highland Retreat',
          intro: 'Private tea-estate sanctuary.',
          content: 'Published story live for guests.',
          status: 'published',
        },
      });
      assert.strictEqual(publishSave.status, 200);

      const publicPublished = await httpRequest(port, 'GET', '/api/about');
      assert.strictEqual(publicPublished.status, 200);
      assert.strictEqual(publicPublished.body.data.title, 'Haputale Highland Retreat');
      assert.strictEqual(publicPublished.body.data.content, 'Published story live for guests.');
    });

    console.log('\n--- 3. Mobile Guest Profile Editing & Cross-Module JWT Revocation ---');

    await checkAsync('Mobile guest profile editing persists to PostgreSQL and syncs across /users/profile and /auth/me', async () => {
      const updateRes = await httpRequest(port, 'PUT', '/api/users/profile', {
        token: guestToken,
        body: {
          name: 'Amelia E. Hart',
          phone: '+44 7911 555666',
          country: 'United Kingdom',
          address: '22 Kensington Park, London',
        },
      });
      assert.strictEqual(updateRes.status, 200);
      assert.strictEqual(updateRes.body.data.name, 'Amelia E. Hart');
      assert.strictEqual(updateRes.body.data.phone, '+44 7911 555666');

      const meRes = await httpRequest(port, 'GET', '/api/auth/me', { token: guestToken });
      assert.strictEqual(meRes.status, 200);
      assert.strictEqual(meRes.body.data.name, 'Amelia E. Hart');
      assert.strictEqual(meRes.body.data.address, '22 Kensington Park, London');
    });

    await checkAsync('Password change revokes prior JWT consistently across Auth, Profile, Bookings, and Food Orders', async () => {
      const chg = await httpRequest(port, 'PUT', '/api/users/change-password', {
        token: guestToken,
        body: {
          currentPassword: 'Password123!',
          newPassword: 'UpdatedGuest789!',
          confirmPassword: 'UpdatedGuest789!',
        },
      });
      assert.strictEqual(chg.status, 200);

      for (const endpoint of ['/api/auth/me', '/api/users/profile', '/api/bookings/4', '/api/food/orders/my-orders']) {
        const res = await httpRequest(port, 'GET', endpoint, { token: guestToken });
        assert.strictEqual(res.status, 401, `Expected 401 TOKEN_REVOKED on ${endpoint}, got ${res.status}`);
        assert.strictEqual(res.body.code, 'TOKEN_REVOKED');
      }

      const freshGuestToken = await login(port, 'amelia@example.com', 'UpdatedGuest789!');
      const ownBooking = await httpRequest(port, 'GET', '/api/bookings/4', { token: freshGuestToken });
      assert.strictEqual(ownBooking.status, 200);

      // Restore seeded dev password so subsequent isolated test suites remain deterministic
      const restore = await httpRequest(port, 'PUT', '/api/users/change-password', {
        token: freshGuestToken,
        body: {
          currentPassword: 'UpdatedGuest789!',
          newPassword: 'Password123!',
          confirmPassword: 'Password123!',
        },
      });
      assert.strictEqual(restore.status, 200);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await db.end().catch(() => {});
  }

  console.log('\n===================================================================');
  console.log(` CROSS-PHASE INTEGRATION SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('===================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(async (err) => {
  console.error('Fatal error in verifyCrossPhaseIntegration:', err);
  await db.end().catch(() => {});
  process.exit(1);
});
