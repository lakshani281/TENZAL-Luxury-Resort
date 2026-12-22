/**
 * Shared TENZAL Luxury Resort Design Tokens & Currency Helpers
 */

import { Platform } from 'react-native';

export const COLORS = {
  background: '#FAF9F4',
  surface: '#FFFFFF',
  surfaceAlt: '#F4F1EA',
  primary: '#275965',
  primaryDark: '#183642',
  primarySoft: '#E6F1F3',
  accentWarm: '#D6B89C',
  border: '#E5DFD5',
  borderLight: '#EFECE4',
  text: '#1D3333',
  textSecondary: '#5F6E70',
  textMuted: '#898A86',
  success: '#15803D',
  successBg: '#DCFCE7',
  warning: '#B45309',
  warningBg: '#FEF3C7',
  danger: '#C53030',
  dangerBg: '#FEE2E2',
  white: '#FFFFFF',
};

export const SERIF_FONT = Platform.OS === 'ios' ? 'Georgia' : 'serif';

export function formatLkr(amount, { showDecimals = false } = {}) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 'LKR 0';
  return `LKR ${num.toLocaleString('en-US', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  })}`;
}

export function formatShortDate(dateValue) {
  if (!dateValue) return '—';
  const raw = String(dateValue).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!iso) return raw;
  const dt = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
  if (Number.isNaN(dt.getTime())) return raw.slice(0, 10);
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
