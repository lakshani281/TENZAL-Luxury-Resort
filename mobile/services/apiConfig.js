/**
 * Centralized API Configuration & HTTP Client
 * TENZAL Luxury Resort — Mobile Application
 *
 * Uses EXPO_PUBLIC_API_URL for staging/production HTTPS and physical device testing,
 * with explicit __DEV__-only loopback defaults for Android Emulator / iOS Simulator / Web.
 */

import { Platform } from 'react-native';

export const DEFAULT_TIMEOUT_MS = 12000;

function isDevRuntime() {
  return typeof __DEV__ !== 'undefined' ? Boolean(__DEV__) : process.env.NODE_ENV !== 'production';
}

/**
 * Resolve the backend API origin (without trailing /api or trailing slash).
 * Throws a clear configuration error outside development if EXPO_PUBLIC_API_URL is unset.
 */
export function getBackendOrigin() {
  const configured =
    typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL
      ? String(process.env.EXPO_PUBLIC_API_URL).trim()
      : '';

  if (configured) {
    return configured.replace(/\/api\/?$/i, '').replace(/\/+$/, '');
  }

  if (!isDevRuntime()) {
    throw new Error(
      'EXPO_PUBLIC_API_URL is not configured. Set EXPO_PUBLIC_API_URL to your HTTPS backend origin before building.'
    );
  }

  const devLanIp =
    typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_DEV_LAN_IP
      ? String(process.env.EXPO_PUBLIC_DEV_LAN_IP).trim()
      : '';

  if (devLanIp) {
    return `http://${devLanIp}:5000`;
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:5000';
  }

  return 'http://localhost:5000';
}

/**
 * Perform a JSON HTTP request with timeout and consistent structured errors.
 */
export async function apiRequest(path, { method = 'GET', body = null, token = null, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const origin = getBackendOrigin();
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${origin}${cleanPath}`;

    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (token && typeof token === 'string' && token.trim()) {
      headers.Authorization = `Bearer ${token.trim()}`;
    }

    const response = await fetch(url, {
      method,
      headers,
      signal: controller.signal,
      ...(body !== null && body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    let parsed = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        parsed = await response.json();
      } catch {
        // Ignore non-JSON body
      }
    }

    if (!response.ok) {
      const validationMsg =
        Array.isArray(parsed?.errors) && parsed.errors.length > 0
          ? parsed.errors.join(' ')
          : null;
      const msg = validationMsg || parsed?.message || parsed?.error || `Request failed (HTTP ${response.status})`;
      const err = new Error(msg);
      err.status = response.status;
      err.code = parsed?.code;
      err.errors = parsed?.errors || null;
      err.data = parsed;
      throw err;
    }

    return parsed;
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeoutErr = new Error('Request timed out. Please check your connection and try again.');
      timeoutErr.code = 'ETIMEDOUT';
      throw timeoutErr;
    }
    if (!error?.status && error?.code !== 'ETIMEDOUT') {
      const netErr = new Error(
        error?.message?.includes('EXPO_PUBLIC_API_URL')
          ? error.message
          : 'Unable to reach the TENZAL resort server. Please check your network connection.'
      );
      netErr.code = 'ENETWORK';
      throw netErr;
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export default {
  DEFAULT_TIMEOUT_MS,
  getBackendOrigin,
  apiRequest,
};
