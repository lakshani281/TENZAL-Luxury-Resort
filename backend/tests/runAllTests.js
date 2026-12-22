/**
 * Unified Backend Test Suite Runner
 * Runs all in-memory/unit test suites, and optionally runs all real-PostgreSQL
 * integration suites when --with-pg (or DB_USE_MEMORY=false) is supplied.
 */

const { spawnSync } = require('child_process');
const path = require('path');

const BACKEND_DIR = path.resolve(__dirname, '..');
const withPg =
  process.argv.includes('--with-pg') ||
  process.argv.includes('--pg') ||
  process.env.DB_USE_MEMORY === 'false';

const MEMORY_SUITES = [
  'tests/verifyDbUnification.js',
  'tests/verifySecurityHardening.js',
  'tests/verifyAuthAndUser.js',
  'tests/verifySecurityAndAuth.js',
  'tests/verifyFoodAuthIntegration.js',
  'tests/verifyFoodOrderListing.js',
];

const PG_SUITES = [
  'tests/verifyPhase1Backend.js',
  'tests/verifyCrossPhaseIntegration.js',
  'tests/verifyCompleteProject.js',
];

function runSuite(relPath, extraEnv) {
  console.log(`\n>>> Running ${relPath} ...`);
  const res = spawnSync(process.execPath, [relPath], {
    cwd: BACKEND_DIR,
    env: { ...process.env, ...extraEnv },
    stdio: 'inherit',
  });
  return res.status === 0;
}

let passedSuites = 0;
let failedSuites = 0;

for (const suite of MEMORY_SUITES) {
  const ok = runSuite(suite, { DB_USE_MEMORY: 'true', NODE_ENV: 'test' });
  if (ok) passedSuites++;
  else failedSuites++;
}

if (withPg) {
  for (const suite of PG_SUITES) {
    const ok = runSuite(suite, { DB_USE_MEMORY: 'false', NODE_ENV: 'test', EMAIL_PROVIDER: 'memory' });
    if (ok) passedSuites++;
    else failedSuites++;
  }
} else {
  console.log('\n[INFO] Skipping real-PostgreSQL suites (pass --with-pg with an isolated test DB to run them).');
}

console.log('\n======================================================');
console.log(` BACKEND RUNNER: ${passedSuites} SUITES PASSED, ${failedSuites} SUITES FAILED`);
console.log('======================================================');
process.exit(failedSuites > 0 ? 1 : 0);
