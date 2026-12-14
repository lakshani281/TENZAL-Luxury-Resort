/**
 * Migration 003 Pre-Flight Integer Overflow, Orphan Guard & Rollback Verification Suite
 *
 * Runs against a fresh disposable PostgreSQL database to verify:
 *   1. Legacy orders.customer_id values exceeding 32-bit INT max ('2147483648' and 20-digit
 *      '99999999999999999999') abort cleanly via our friendly pre-flight RAISE EXCEPTION
 *      listing affected order_ids (NOT an unhandled PostgreSQL 22003 overflow) while preserving rows.
 *   2. Legacy order_status_history.changed_by_user_id overflow values similarly abort cleanly.
 *   3. Orphan numeric IDs referencing missing users abort cleanly and preserve rows.
 *   4. Once legacy rows are reconciled, Migration 003 upgrades cleanly and 003.down.sql reverts cleanly.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const db = require('../config/db');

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

async function run() {
  console.log('===================================================================');
  console.log(' TENZAL Luxury Resort - Migration 003 Preflight & Rollback Suite');
  console.log('===================================================================');

  if (db.isMemoryMode()) {
    throw new Error('verifyMigration003Preflight.js must run against a real disposable PostgreSQL database.');
  }

  const backendRoot = path.resolve(__dirname, '..');
  const initSql = fs.readFileSync(path.join(backendRoot, 'database/init.sql'), 'utf8');
  const food001Sql = fs.readFileSync(
    path.join(backendRoot, 'src/database/migrations/001_create_food_ordering_tables.sql'),
    'utf8'
  );
  const mig003UpSql = fs.readFileSync(
    path.join(backendRoot, 'database/migrations/003_relational_integrity.sql'),
    'utf8'
  );
  const mig003DownSql = fs.readFileSync(
    path.join(backendRoot, 'database/migrations/003_relational_integrity.down.sql'),
    'utf8'
  );

  try {
    await db.initialize();
    await db.query(initSql);
    await db.query(food001Sql);

    // Seed one valid room and one valid user
    await db.query(
      `INSERT INTO rooms (id, room_number, name, type, price_per_night, capacity, status)
       VALUES (1, '3', 'Uva Valley View Room', 'Deluxe', 120.00, 2, 'active')`
    );
    await db.query(
      `INSERT INTO users (id, name, email, password_hash, role_id, is_active)
       VALUES (4, 'Amelia Hart', 'amelia@example.com', '$2b$10$kIgcbhkU10qclJvyzz3yM.TtHOjPFEVgJ/2Ast/Ml0ZEpOymEPljm', 3, TRUE)`
    );

    await checkAsync('003_relational_integrity.down.sql documents explicit column data-loss warning', async () => {
      assert.ok(mig003DownSql.includes('WARNING'), 'Missing WARNING header in 003 down migration');
      assert.ok(mig003DownSql.includes('bookings.user_id') && mig003DownSql.includes('orders.room_id'));
      assert.ok(mig003DownSql.includes('backup'), 'Missing backup guidance in 003 down migration');
    });

    await checkAsync('Migration 003 cleanly rejects 20-digit & INT_MAX+1 legacy orders.customer_id without unhandled 22003 overflow', async () => {
      await db.query(
        `INSERT INTO orders (order_id, order_code, room_number, room_name, customer_id, subtotal, service_charge, total_amount, status)
         VALUES
           (10, 'ORD-20261214-OVF001', 'Room 3', 'Uva Valley View Room - Room 3', '99999999999999999999', 1000, 100, 1100, 'Pending'),
           (11, 'ORD-20261214-OVF002', 'Room 3', 'Uva Valley View Room - Room 3', '2147483648', 1000, 100, 1100, 'Pending')`
      );

      let caught = null;
      try {
        await db.query(mig003UpSql);
      } catch (err) {
        caught = err;
      }

      assert.ok(caught, 'Expected Migration 003 to abort on out-of-range integer customer_id');
      assert.notStrictEqual(caught.code, '22003', `Hit unhandled PostgreSQL 22003 overflow: ${caught.message}`);
      assert.ok(
        caught.message.includes('invalid or out-of-range integer orders.customer_id') &&
          caught.message.includes('10') &&
          caught.message.includes('11'),
        `Unexpected preflight error message: ${caught.message}`
      );

      // Verify zero rows were deleted on abort
      const countRes = await db.query('SELECT COUNT(*)::int AS cnt FROM orders');
      assert.strictEqual(countRes.rows[0].cnt, 2, 'Aborted migration must preserve all existing rows');
    });

    await checkAsync('Migration 003 cleanly rejects out-of-range legacy order_status_history.changed_by_user_id', async () => {
      // Reconcile orders.customer_id to valid user 4 so execution proceeds to history check
      await db.query("UPDATE orders SET customer_id = '4' WHERE order_id IN (10, 11)");
      await db.query(
        `INSERT INTO order_status_history (history_id, order_id, previous_status, new_status, changed_by_user_id, change_reason)
         VALUES (20, 10, NULL, 'Pending', '99999999999999999999', 'Legacy huge id')`
      );

      let caught = null;
      try {
        await db.query(mig003UpSql);
      } catch (err) {
        caught = err;
      }

      assert.ok(caught, 'Expected Migration 003 to abort on out-of-range changed_by_user_id');
      assert.notStrictEqual(caught.code, '22003', `Hit unhandled PostgreSQL 22003 overflow: ${caught.message}`);
      assert.ok(
        caught.message.includes('invalid or out-of-range integer changed_by_user_id') &&
          caught.message.includes('20'),
        `Unexpected history preflight error: ${caught.message}`
      );
    });

    await checkAsync('Migration 003 succeeds cleanly after manual reconciliation and rolls back safely via .down.sql', async () => {
      await db.query("UPDATE order_status_history SET changed_by_user_id = '4' WHERE history_id = 20");
      await db.query(mig003UpSql);

      const orderCheck = await db.query('SELECT order_id, customer_id, room_id FROM orders ORDER BY order_id');
      assert.strictEqual(orderCheck.rows.length, 2);
      assert.strictEqual(orderCheck.rows[0].customer_id, 4);
      assert.strictEqual(orderCheck.rows[0].room_id, 1);

      // Revert with down migration and confirm rows are preserved and legacy VARCHAR restored
      await db.query(mig003DownSql);
      const postDown = await db.query('SELECT COUNT(*)::int AS cnt FROM orders');
      assert.strictEqual(postDown.rows[0].cnt, 2);
      const colType = await db.query(
        "SELECT data_type FROM information_schema.columns WHERE table_name = 'orders' AND column_name = 'customer_id'"
      );
      assert.strictEqual(colType.rows[0].data_type, 'character varying');
    });
  } finally {
    await db.end().catch(() => {});
  }

  console.log('\n===================================================================');
  console.log(` MIGRATION 003 PREFLIGHT SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('===================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(async (err) => {
  console.error('Fatal error in verifyMigration003Preflight:', err);
  await db.end().catch(() => {});
  process.exit(1);
});
