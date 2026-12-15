/**
 * Environment-Controlled Express Trust Proxy Configuration
 * TENZAL Luxury Resort
 *
 * Security Principle:
 *   Never blindly trust all proxies (TRUST_PROXY=true permits X-Forwarded-For spoofing
 *   which bypasses IP-based rate limiting).
 *
 * Supported TRUST_PROXY values:
 *   - unset / '' / 'false' / '0' : false (direct connections only; default safe setting)
 *   - positive integer (e.g. '1', '2') : trust N proxy hops (standard behind Nginx / Render / ALB)
 *   - Express named presets : 'loopback', 'linklocal', 'uniquelocal'
 *   - comma-separated IP/CIDR/preset list (e.g. 'loopback, 10.0.0.0/8')
 *
 * Rejected:
 *   - 'true' / '*' / negative integers / malformed values throw an explicit startup error.
 */

const net = require('net');

const ALLOWED_PRESETS = new Set(['loopback', 'linklocal', 'uniquelocal']);

function isValidProxyToken(token) {
  const lower = token.toLowerCase();
  if (ALLOWED_PRESETS.has(lower)) return true;

  const parts = token.split('/');
  if (parts.length > 2) return false;

  const [ipPart, maskPart] = parts;
  const ipVersion = net.isIP(ipPart);
  if (ipVersion === 0) return false;

  if (maskPart !== undefined) {
    if (!/^\d+$/.test(maskPart)) return false;
    const mask = Number(maskPart);
    const maxMask = ipVersion === 4 ? 32 : 128;
    if (mask < 0 || mask > maxMask) return false;
  }

  return true;
}

function resolveTrustProxy(env = process.env) {
  const raw = env.TRUST_PROXY;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return false;
  }

  const trimmed = String(raw).trim();
  const lower = trimmed.toLowerCase();

  if (lower === 'false' || lower === '0' || lower === 'off') {
    return false;
  }

  if (lower === 'true' || lower === '*') {
    throw new Error(
      'Unsafe TRUST_PROXY configuration ("true" or "*"). Specify an explicit proxy hop count (e.g. "1") or trusted subnet/preset (e.g. "loopback").'
    );
  }

  if (/^[1-9]\d*$/.test(trimmed)) {
    const hops = Number(trimmed);
    if (hops > 10) {
      throw new Error('Invalid TRUST_PROXY hop count. Expected an integer between 1 and 10.');
    }
    return hops;
  }

  const tokens = trimmed
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0 || !tokens.every(isValidProxyToken)) {
    throw new Error(
      `Invalid TRUST_PROXY configuration "${trimmed}". Expected false, a hop count (1-10), or trusted IP/CIDR/presets (loopback, linklocal, uniquelocal).`
    );
  }

  return tokens.length === 1 ? tokens[0] : tokens;
}

module.exports = {
  resolveTrustProxy,
};
