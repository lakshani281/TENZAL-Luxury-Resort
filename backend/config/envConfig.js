/**
 * Environment Classification & Hardening Helpers
 * TENZAL Luxury Resort
 *
 * Security Policy:
 *   Any NODE_ENV other than explicit 'development' or 'test' (including
 *   'production', 'staging', 'PRODUCTION', or unset) is treated as
 *   production-hardened so staging or misconfigured deployments never
 *   silently inherit insecure development defaults.
 */

const NON_PROD_ENVS = new Set(['development', 'test']);

function getNormalizedNodeEnv(env = process.env) {
  if (typeof env === 'string') {
    return env.trim().toLowerCase();
  }
  return String(env?.NODE_ENV || '').trim().toLowerCase();
}

function isDevelopmentOrTest(env = process.env) {
  return NON_PROD_ENVS.has(getNormalizedNodeEnv(env));
}

function isProductionHardened(env = process.env) {
  return !isDevelopmentOrTest(env);
}

/**
 * Resolve current calendar date (YYYY-MM-DD) in the resort's local timezone
 * (default: Asia/Colombo, UTC+05:30).
 */
function getResortTimeZone(env = process.env) {
  const configured = String(env?.RESORT_TIMEZONE || '').trim();
  return configured || 'Asia/Colombo';
}

function getResortTodayIso(now = new Date(), env = process.env) {
  const tz = getResortTimeZone(env);
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const formatted = formatter.format(now);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback to UTC+5:30 arithmetic if Intl timezone data is unavailable
  }
  const offsetMs = 5.5 * 60 * 60 * 1000;
  const shifted = new Date(now.getTime() + offsetMs);
  return shifted.toISOString().slice(0, 10);
}

module.exports = {
  getNormalizedNodeEnv,
  isDevelopmentOrTest,
  isProductionHardened,
  getResortTimeZone,
  getResortTodayIso,
};
