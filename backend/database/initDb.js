/**
 * Canonical PostgreSQL Database Initialization & Migration Runner
 * TENZAL Luxury Resort
 *
 * Usage:
 *   node database/initDb.js               -> Schema + Migrations only (production-safe)
 *   node database/initDb.js --seed-menu   -> Schema + Migrations + Food Menu catalog seed
 *   node database/initDb.js --seed-dev    -> Schema + Migrations + Menu + Dev/Test seeds
 *                                            (strictly blocked when NODE_ENV=production)
 */

const fs = require('fs');
const path = require('path');

// Resolve backend/.env reliably regardless of current working directory
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const db = require('../config/db');

const BACKEND_ROOT = path.resolve(__dirname, '..');

const SCHEMA_AND_MIGRATIONS = [
  { label: 'Core Base Schema', relPath: 'database/init.sql' },
  { label: 'Food Ordering Tables (001)', relPath: 'src/database/migrations/001_create_food_ordering_tables.sql' },
  { label: 'Relational Integrity (003)', relPath: 'database/migrations/003_relational_integrity.sql' },
  { label: 'Security & Booking Integrity (004)', relPath: 'database/migrations/004_security_and_booking_integrity.sql' },
];

const FOOD_MENU_SEED = {
  label: 'Food Menu Catalog Seed (002)',
  relPath: 'database/002_seed_food_menu.sql',
};

const DEV_SEED = {
  label: 'Development & Test Seed (dev_seed.sql)',
  relPath: 'database/seeds/dev_seed.sql',
};

async function runSqlFile(entry) {
  const fullPath = path.join(BACKEND_ROOT, entry.relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Required SQL file not found: ${entry.relPath}`);
  }
  const sql = fs.readFileSync(fullPath, 'utf8');
  console.log(`[DB Init] Applying ${entry.label} (${entry.relPath})...`);
  await db.query(sql);
}

async function initializeDatabase({ seedMenu = false, seedDev = false } = {}) {
  if (db.isMemoryMode()) {
    throw new Error('Cannot run PostgreSQL database initialization while DB_USE_MEMORY=true.');
  }

  if (seedDev && process.env.NODE_ENV === 'production') {
    throw new Error(
      'Refusing to run development seed data (dev_seed.sql) when NODE_ENV=production. Provision production administrator accounts securely.'
    );
  }

  await db.initialize();

  for (const step of SCHEMA_AND_MIGRATIONS) {
    await runSqlFile(step);
  }

  if (seedMenu || seedDev) {
    await runSqlFile(FOOD_MENU_SEED);
  }

  if (seedDev) {
    await runSqlFile(DEV_SEED);
  }

  console.log('[DB Init] Database initialization completed successfully.');
}

if (require.main === module) {
  const args = new Set(process.argv.slice(2));
  const seedMenu = args.has('--seed-menu');
  const seedDev = args.has('--seed-dev');

  initializeDatabase({ seedMenu, seedDev })
    .then(() => db.end())
    .then(() => process.exit(0))
    .catch(async (err) => {
      console.error('[DB Init] Failed:', err.message);
      await db.end().catch(() => {});
      process.exit(1);
    });
}

module.exports = {
  initializeDatabase,
  SCHEMA_AND_MIGRATIONS,
  FOOD_MENU_SEED,
  DEV_SEED,
};
