/**
 * Canonical PostgreSQL Database Initialization & Tracked Migration Runner
 * TENZAL Luxury Resort
 *
 * Tracks applied schema migrations in `schema_migrations` with SHA-256 checksums
 * so migrations execute in strict deterministic order without duplicate execution.
 *
 * Usage:
 *   node database/initDb.js                      -> Schema + Migrations only (production-safe)
 *   node database/initDb.js --seed-menu          -> Schema + Migrations + Food Menu catalog seed
 *   node database/initDb.js --seed-destinations  -> Schema + Migrations + Destinations catalog seed
 *   node database/initDb.js --seed-dev           -> Schema + Migrations + Catalogs + Dev/Test seeds
 *                                                   (strictly blocked in non-dev/test environments)
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Resolve backend/.env reliably regardless of current working directory
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const { isProductionHardened } = require('../config/envConfig');

// Refuse --seed-dev in production-hardened mode BEFORE loading db.js
// (avoids unrelated missing DB_PASSWORD errors masking the seed-dev safety refusal)
if (require.main === module && process.argv.includes('--seed-dev') && isProductionHardened(process.env)) {
  console.error(
    '[DB Init] Failed: Refusing to run development seed data (dev_seed.sql) outside explicit development/test environments (NODE_ENV=development or NODE_ENV=test). Provision production administrator accounts securely.'
  );
  process.exit(1);
}

const db = require('../config/db');

const BACKEND_ROOT = path.resolve(__dirname, '..');

/**
 * Ordered schema migrations with unique canonical identifiers.
 * Note: src/database/migrations/002_create_destinations_table.sql is a schema migration,
 * whereas database/002_seed_food_menu.sql is an optional catalog seed; unique IDs
 * resolve the legacy "002" filename prefix collision safely without renaming files.
 */
const SCHEMA_AND_MIGRATIONS = [
  {
    id: '000_core_base_schema',
    label: 'Core Base Schema',
    relPath: 'database/init.sql',
  },
  {
    id: '001_food_ordering_tables',
    label: 'Food Ordering Tables (001)',
    relPath: 'src/database/migrations/001_create_food_ordering_tables.sql',
  },
  {
    id: '002_destinations_tables',
    label: 'Destination Discovery Tables (002)',
    relPath: 'src/database/migrations/002_create_destinations_table.sql',
  },
  {
    id: '003_relational_integrity',
    label: 'Relational Integrity (003)',
    relPath: 'database/migrations/003_relational_integrity.sql',
  },
  {
    id: '004_security_and_booking_integrity',
    label: 'Security & Booking Integrity (004)',
    relPath: 'database/migrations/004_security_and_booking_integrity.sql',
  },
  {
    id: '005_complete_platform_integrity_and_features',
    label: 'Complete Platform Integrity & Features (005)',
    relPath: 'database/migrations/005_complete_platform_integrity_and_features.sql',
  },
];

const FOOD_MENU_SEED = {
  id: 'seed_food_menu_catalog',
  label: 'Food Menu Catalog Seed (002)',
  relPath: 'database/002_seed_food_menu.sql',
};

const DESTINATIONS_SEED = {
  id: 'seed_destinations_catalog',
  label: 'Destinations Catalog Seed',
  relPath: 'database/seeds/destinations_seed.sql',
};

const DEV_SEED = {
  id: 'seed_dev_data',
  label: 'Development & Test Seed (dev_seed.sql)',
  relPath: 'database/seeds/dev_seed.sql',
};

function computeChecksum(sql) {
  return crypto.createHash('sha256').update(sql.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}

async function ensureMigrationsTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id VARCHAR(120) PRIMARY KEY,
      filename VARCHAR(255) NOT NULL,
      checksum CHAR(64) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

async function getAppliedMigrations() {
  const res = await db.query('SELECT id, filename, checksum, applied_at FROM schema_migrations ORDER BY id ASC');
  return new Map((res.rows || []).map((row) => [row.id, row]));
}

async function runSqlFile(entry) {
  const fullPath = path.join(BACKEND_ROOT, entry.relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Required SQL file not found: ${entry.relPath}`);
  }
  const sql = fs.readFileSync(fullPath, 'utf8');
  console.log(`[DB Init] Applying ${entry.label} (${entry.relPath})...`);
  await db.query(sql);
  return computeChecksum(sql);
}

async function runTrackedMigration(entry, appliedMap) {
  const fullPath = path.join(BACKEND_ROOT, entry.relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Required migration file not found: ${entry.relPath}`);
  }
  const sql = fs.readFileSync(fullPath, 'utf8');
  const checksum = computeChecksum(sql);

  const existing = appliedMap.get(entry.id);
  if (existing) {
    if (existing.checksum !== checksum) {
      console.warn(
        `[DB Init] Warning: Migration '${entry.id}' (${entry.relPath}) checksum changed since it was applied on ${existing.applied_at}. Skipping re-execution to protect existing data.`
      );
    } else {
      console.log(`[DB Init] Skipping already applied migration: ${entry.id}`);
    }
    return { id: entry.id, status: 'skipped' };
  }

  console.log(`[DB Init] Applying migration ${entry.id}: ${entry.label} (${entry.relPath})...`);
  await db.query(sql);
  await db.query(
    `INSERT INTO schema_migrations (id, filename, checksum, applied_at)
     VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
     ON CONFLICT (id) DO NOTHING`,
    [entry.id, entry.relPath, checksum]
  );
  return { id: entry.id, status: 'applied' };
}

async function initializeDatabase({
  seedMenu = false,
  seedDestinations = false,
  seedDev = false,
} = {}) {
  if (db.isMemoryMode()) {
    throw new Error('Cannot run PostgreSQL database initialization while DB_USE_MEMORY=true.');
  }

  if (seedDev && isProductionHardened(process.env)) {
    throw new Error(
      'Refusing to run development seed data (dev_seed.sql) outside explicit development/test environments (NODE_ENV=development or NODE_ENV=test). Provision production administrator accounts securely.'
    );
  }

  await db.initialize();
  await ensureMigrationsTable();

  const appliedMap = await getAppliedMigrations();
  const migrationResults = [];

  for (const step of SCHEMA_AND_MIGRATIONS) {
    const result = await runTrackedMigration(step, appliedMap);
    migrationResults.push(result);
  }

  if (seedMenu || seedDev) {
    await runSqlFile(FOOD_MENU_SEED);
  }

  if (seedDestinations || seedDev) {
    await runSqlFile(DESTINATIONS_SEED);
  }

  if (seedDev) {
    await runSqlFile(DEV_SEED);
  }

  console.log('[DB Init] Database initialization completed successfully.');
  return {
    migrations: migrationResults,
    applied: migrationResults.filter((m) => m.status === 'applied').map((m) => m.id),
    skipped: migrationResults.filter((m) => m.status === 'skipped').map((m) => m.id),
  };
}

if (require.main === module) {
  const args = new Set(process.argv.slice(2));
  const seedMenu = args.has('--seed-menu');
  const seedDestinations = args.has('--seed-destinations');
  const seedDev = args.has('--seed-dev');

  initializeDatabase({ seedMenu, seedDestinations, seedDev })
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
  ensureMigrationsTable,
  getAppliedMigrations,
  SCHEMA_AND_MIGRATIONS,
  FOOD_MENU_SEED,
  DESTINATIONS_SEED,
  DEV_SEED,
};
