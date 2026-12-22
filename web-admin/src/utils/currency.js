/**
 * Shared Currency & Date Formatting Helpers (LKR standard)
 * TENZAL Luxury Resort — Web Admin
 */

export function formatLkr(amount, { showDecimals = false } = {}) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 'LKR 0';
  return `LKR ${num.toLocaleString('en-LK', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  })}`;
}

export function formatShortDate(dateValue) {
  if (!dateValue) return '—';
  const raw = String(dateValue).trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const d = isoMatch
    ? new Date(Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])))
    : new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(isoMatch ? { timeZone: 'UTC' } : {}),
  });
}
