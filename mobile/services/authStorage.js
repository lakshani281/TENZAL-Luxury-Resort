/**
 * =============================================================================
 * TENZAL Luxury Resort - Canonical Mobile Authentication & Secure Storage
 * File: mobile/services/authStorage.js
 * =============================================================================
 * Single source of truth for mobile JWT credential storage and auth/profile APIs.
 *
 * SECURE STORAGE STRATEGY:
 * - Native (iOS / Android): JWT token is stored EXCLUSIVELY in `expo-secure-store`
 *   (iOS Keychain / Android Keystore) under key `tenzal_auth_token`. Native tokens
 *   are NEVER written to plaintext AsyncStorage. Any legacy plaintext token found
 *   in AsyncStorage is migrated/removed automatically.
 * - Web (`Platform.OS === 'web'`): Expo SecureStore is unavailable in browsers.
 *   Tokens are kept in tab-scoped `window.sessionStorage` (plus in-memory runtime
 *   fallback) rather than persistent `window.localStorage` so sessions clear when
 *   the browser tab closes. Legacy localStorage token keys are cleaned on logout.
 * - Non-sensitive cached display profile (`@tenzal_auth_user`) may be cached in
 *   AsyncStorage (native) or sessionStorage (web) for immediate startup rendering
 *   and re-validated against `GET /api/auth/me`.
 *
 * SAFETY GUARANTEE:
 * - Login / logout / invalidation clears ONLY authentication keys.
 * - NEVER touches or deletes `@tenzal_food_orders` (local device food receipts).
 * =============================================================================
 */

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { getBackendOrigin, DEFAULT_TIMEOUT_MS } from './apiConfig';

// SecureStore requires keys containing only [A-Za-z0-9._-] (no '@' symbol)
const SECURE_TOKEN_KEY = 'tenzal_auth_token';
const LEGACY_TOKEN_KEY = '@tenzal_auth_token';
const USER_KEY = '@tenzal_auth_user';

// In-memory runtime session (always authoritative during active process)
let runtimeToken = null;
let runtimeUser = null;

// Subscribers notified whenever an authenticated API call returns 401 / revoked
const authInvalidatedListeners = new Set();

export function subscribeAuthInvalidated(listener) {
  if (typeof listener !== 'function') return () => {};
  authInvalidatedListeners.add(listener);
  return () => {
    authInvalidatedListeners.delete(listener);
  };
}

export function notifyAuthInvalidated(reason = 'SESSION_EXPIRED') {
  for (const listener of authInvalidatedListeners) {
    try {
      listener(reason);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}

/**
 * Returns true ONLY for explicit session invalidation errors:
 * - HTTP 401 Unauthorized (expired, invalid, or revoked JWT)
 * - HTTP 403 Forbidden with code === 'ACCOUNT_DEACTIVATED'
 * Never treats generic 403 role/ownership denials as expired sessions.
 */
export function isSessionInvalidationError(err) {
  if (!err) return false;
  const status = err.status;
  const code = err.code || err.data?.code;
  return status === 401 || (status === 403 && code === 'ACCOUNT_DEACTIVATED');
}

function isWebPlatform() {
  return Platform.OS === 'web';
}

function getWebSessionStorage() {
  try {
    if (isWebPlatform() && typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Blocked by browser privacy settings
  }
  return null;
}

function getWebLocalStorage() {
  try {
    if (isWebPlatform() && typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Blocked by browser privacy settings
  }
  return null;
}

/**
 * Pure-JS fallback for base64 decoding when global `atob` is unavailable on native runtimes.
 */
function decodeBase64Url(input) {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  if (typeof atob === 'function') {
    return atob(padded);
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  let output = '';
  for (let i = 0; i < padded.length; i += 4) {
    const e1 = chars.indexOf(padded[i]);
    const e2 = chars.indexOf(padded[i + 1]);
    const e3 = chars.indexOf(padded[i + 2]);
    const e4 = chars.indexOf(padded[i + 3]);
    const c1 = (e1 << 2) | (e2 >> 4);
    const c2 = ((e2 & 15) << 4) | (e3 >> 2);
    const c3 = ((e3 & 3) << 6) | e4;
    output += String.fromCharCode(c1);
    if (e3 !== 64 && padded[i + 2] !== '=') output += String.fromCharCode(c2);
    if (e4 !== 64 && padded[i + 3] !== '=') output += String.fromCharCode(c3);
  }
  return output;
}

/**
 * Retrieve the active JWT authentication token.
 * - Native: reads exclusively from Expo SecureStore (cleans up any legacy AsyncStorage copy).
 * - Web: reads from runtime memory or tab-scoped sessionStorage.
 *
 * @returns {Promise<string|null>}
 */
export async function getAuthToken() {
  if (runtimeToken) {
    return runtimeToken;
  }

  try {
    if (isWebPlatform()) {
      // Proactively purge legacy plaintext auth keys from localStorage on Web startup
      // without touching unrelated localStorage entries (such as @tenzal_food_orders).
      const ls = getWebLocalStorage();
      if (ls) {
        ls.removeItem(LEGACY_TOKEN_KEY);
        ls.removeItem(USER_KEY);
      }

      const sess = getWebSessionStorage();
      const webToken = sess ? sess.getItem(SECURE_TOKEN_KEY) : null;
      if (webToken) {
        runtimeToken = webToken;
        return webToken;
      }
      return null;
    }

    const secureToken = await SecureStore.getItemAsync(SECURE_TOKEN_KEY);
    if (secureToken) {
      runtimeToken = secureToken;
      // Ensure no legacy plaintext token lingers in AsyncStorage
      await AsyncStorage.removeItem(LEGACY_TOKEN_KEY).catch(() => {});
      return secureToken;
    }

    // One-time secure migration if a pre-upgrade plaintext token existed in AsyncStorage
    const legacyToken = await AsyncStorage.getItem(LEGACY_TOKEN_KEY).catch(() => null);
    if (legacyToken) {
      await SecureStore.setItemAsync(SECURE_TOKEN_KEY, legacyToken).catch(() => {});
      await AsyncStorage.removeItem(LEGACY_TOKEN_KEY).catch(() => {});
      runtimeToken = legacyToken;
      return legacyToken;
    }

    return null;
  } catch (err) {
    console.warn('[authStorage] Failed to read auth token from secure storage:', err.message || err);
    return runtimeToken;
  }
}

/**
 * Retrieve the cached authenticated user display profile.
 *
 * @returns {Promise<Object|null>}
 */
export async function getAuthUser() {
  if (runtimeUser) {
    return runtimeUser;
  }

  try {
    let jsonStr = null;

    if (isWebPlatform()) {
      const sess = getWebSessionStorage();
      jsonStr = sess ? sess.getItem(USER_KEY) : null;
    } else {
      jsonStr = await AsyncStorage.getItem(USER_KEY);
    }

    if (jsonStr) {
      const parsed = JSON.parse(jsonStr);
      runtimeUser = parsed;
      return parsed;
    }

    return null;
  } catch (err) {
    console.warn('[authStorage] Failed to read cached user profile:', err.message || err);
    return runtimeUser;
  }
}

/**
 * Persist updated user profile metadata without changing the stored JWT.
 *
 * @param {Object} user
 */
export async function setAuthUser(user) {
  runtimeUser = user || null;
  try {
    const userStr = JSON.stringify(user || {});
    if (isWebPlatform()) {
      const sess = getWebSessionStorage();
      if (sess) sess.setItem(USER_KEY, userStr);
    } else {
      await AsyncStorage.setItem(USER_KEY, userStr);
    }
  } catch (err) {
    console.warn('[authStorage] Failed to update cached user profile:', err.message || err);
  }
}

/**
 * Store authenticated session token securely and cache non-sensitive user profile.
 *
 * @param {string} token - Signed JWT bearer token
 * @param {Object} user - User profile object
 * @returns {Promise<void>}
 */
export async function setAuthSession(token, user) {
  runtimeToken = token;
  runtimeUser = user;

  const userStr = JSON.stringify(user || {});

  try {
    if (isWebPlatform()) {
      const sess = getWebSessionStorage();
      if (sess) {
        sess.setItem(SECURE_TOKEN_KEY, token);
        sess.setItem(USER_KEY, userStr);
      }
      // Clean any legacy plaintext localStorage keys from older builds
      const ls = getWebLocalStorage();
      if (ls) {
        ls.removeItem(LEGACY_TOKEN_KEY);
        ls.removeItem(USER_KEY);
      }
      return;
    }

    // Native: store JWT strictly in Expo SecureStore (never plaintext AsyncStorage)
    await SecureStore.setItemAsync(SECURE_TOKEN_KEY, token);
    await AsyncStorage.removeItem(LEGACY_TOKEN_KEY).catch(() => {});
    await AsyncStorage.setItem(USER_KEY, userStr);
  } catch (err) {
    console.warn('[authStorage] Failed to write auth session:', err.message || err);
  }
}

/**
 * Clear the current authenticated session from SecureStore, AsyncStorage, and web storage.
 *
 * STRICT SAFETY RULE:
 * Clears ONLY authentication keys. NEVER deletes `@tenzal_food_orders`.
 *
 * @returns {Promise<void>}
 */
export async function clearAuthSession() {
  runtimeToken = null;
  runtimeUser = null;

  try {
    if (isWebPlatform()) {
      const sess = getWebSessionStorage();
      if (sess) {
        sess.removeItem(SECURE_TOKEN_KEY);
        sess.removeItem(USER_KEY);
      }
      const ls = getWebLocalStorage();
      if (ls) {
        ls.removeItem(LEGACY_TOKEN_KEY);
        ls.removeItem(USER_KEY);
        ls.removeItem(SECURE_TOKEN_KEY);
      }
      return;
    }

    await SecureStore.deleteItemAsync(SECURE_TOKEN_KEY).catch(() => {});
    await AsyncStorage.removeItem(LEGACY_TOKEN_KEY).catch(() => {});
    await AsyncStorage.removeItem(USER_KEY).catch(() => {});
  } catch (err) {
    console.warn('[authStorage] Failed to clear auth session:', err.message || err);
  }
}

/**
 * Check if a JWT token is expired by parsing its standard `exp` claim.
 *
 * @param {string} token
 * @returns {boolean} True if expired or malformed; false if still valid.
 */
export function isTokenExpired(token) {
  if (!token || typeof token !== 'string') return true;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const payload = JSON.parse(decodeBase64Url(parts[1]));
    if (!payload.exp) return false;
    const nowSec = Math.floor(Date.now() / 1000);
    return payload.exp <= nowSec;
  } catch {
    return true;
  }
}

/**
 * Internal fetch helper with timeout and consistent 401 session invalidation.
 */
async function authRequest(path, { method = 'GET', body = null, token = null, handleAuthErrors = true } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  try {
    const origin = getBackendOrigin();
    const url = `${origin}${path}`;
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      method,
      headers,
      signal: controller.signal,
      ...(body !== null ? { body: JSON.stringify(body) } : {}),
    });

    let parsed = null;
    try {
      parsed = await response.json();
    } catch {
      // Non-JSON response
    }

    if (!response.ok) {
      const isDeactivated = response.status === 403 && parsed?.code === 'ACCOUNT_DEACTIVATED';
      if (handleAuthErrors && token && (response.status === 401 || isDeactivated)) {
        await clearAuthSession();
        notifyAuthInvalidated(parsed?.code || 'TOKEN_INVALID');
      }

      const validationMsg =
        Array.isArray(parsed?.errors) && parsed.errors.length > 0
          ? parsed.errors.join(' ')
          : null;
      const msg = validationMsg || parsed?.message || `Request failed (HTTP ${response.status})`;
      const error = new Error(msg);
      error.status = response.status;
      error.code = parsed?.code;
      error.data = parsed;
      throw error;
    }

    return parsed;
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutError = new Error('Request timed out. Please check your connection and try again.');
      timeoutError.code = 'ETIMEDOUT';
      throw timeoutError;
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Authenticate guest credentials with POST /api/auth/login.
 */
export async function login({ email, password }) {
  const res = await authRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    handleAuthErrors: false,
  });

  const token = res?.data?.token;
  const user = res?.data?.user;

  if (!token) {
    throw new Error('Authentication succeeded but token was not returned.');
  }

  await setAuthSession(token, user);
  return { token, user };
}

/**
 * Register a new guest account with POST /api/auth/register.
 */
export async function register({ name, email, password, phone, country, address }) {
  const res = await authRequest('/api/auth/register', {
    method: 'POST',
    body: {
      name,
      email,
      password,
      ...(phone ? { phone } : {}),
      ...(country ? { country } : {}),
      ...(address ? { address } : {}),
    },
    handleAuthErrors: false,
  });

  const token = res?.data?.token;
  const user = res?.data?.user;

  if (!token) {
    throw new Error('Registration succeeded but token was not returned.');
  }

  await setAuthSession(token, user);
  return { token, user };
}

/**
 * Verify and fetch the active authenticated user via GET /api/auth/me.
 */
export async function fetchCurrentUser(providedToken = null) {
  const token = providedToken || (await getAuthToken());
  if (!token) {
    const err = new Error('No authentication session found.');
    err.status = 401;
    throw err;
  }

  const res = await authRequest('/api/auth/me', {
    method: 'GET',
    token,
  });

  const user = res?.data || null;
  if (user) {
    await setAuthUser(user);
  }
  return user;
}

/**
 * Fetch the authenticated user's full profile via GET /api/users/profile.
 */
export async function getProfile(providedToken = null) {
  const token = providedToken || (await getAuthToken());
  if (!token) {
    const err = new Error('Please sign in to view your profile.');
    err.status = 401;
    throw err;
  }

  const res = await authRequest('/api/users/profile', {
    method: 'GET',
    token,
  });

  const profile = res?.data || null;
  if (profile) {
    await setAuthUser(profile);
  }
  return profile;
}

/**
 * Update the authenticated user's profile via PUT /api/users/profile.
 */
export async function updateProfile(profileData, providedToken = null) {
  const token = providedToken || (await getAuthToken());
  if (!token) {
    const err = new Error('Please sign in to update your profile.');
    err.status = 401;
    throw err;
  }

  const res = await authRequest('/api/users/profile', {
    method: 'PUT',
    token,
    body: profileData,
  });

  const updated = res?.data || null;
  if (updated) {
    await setAuthUser(updated);
  }
  return updated;
}

/**
 * Change password via PUT /api/users/change-password and clear revoked session.
 */
export async function changePassword(passwords, providedToken = null) {
  const token = providedToken || (await getAuthToken());
  if (!token) {
    const err = new Error('Please sign in to change your password.');
    err.status = 401;
    throw err;
  }

  const res = await authRequest('/api/users/change-password', {
    method: 'PUT',
    token,
    body: passwords,
  });

  // Backend revokes prior JWTs on password change; clear local token so user re-authenticates cleanly
  await clearAuthSession();
  notifyAuthInvalidated('PASSWORD_CHANGED');
  return res;
}

/**
 * Logout the active guest session.
 * Notifies backend (to revoke server-side token_version) and clears local credentials.
 * Preserves all local food order receipts (@tenzal_food_orders).
 */
export async function logout() {
  try {
    const token = await getAuthToken();
    if (token) {
      await authRequest('/api/auth/logout', {
        method: 'POST',
        token,
        handleAuthErrors: false,
      }).catch(() => {});
    }
  } finally {
    await clearAuthSession();
  }
}

/**
 * Request a password reset email via POST /api/auth/forgot-password.
 */
export async function forgotPassword(email) {
  return authRequest('/api/auth/forgot-password', {
    method: 'POST',
    body: { email: String(email || '').trim().toLowerCase() },
    handleAuthErrors: false,
  });
}

/**
 * Reset password using a single-use reset token via POST /api/auth/reset-password.
 */
export async function resetPassword({ token, newPassword, confirmPassword }) {
  return authRequest('/api/auth/reset-password', {
    method: 'POST',
    body: {
      token: String(token || '').trim(),
      newPassword,
      confirmPassword,
    },
    handleAuthErrors: false,
  });
}

/**
 * Resend verification email for authenticated user via POST /api/auth/resend-verification.
 */
export async function resendVerification(providedToken = null) {
  const token = providedToken || (await getAuthToken());
  if (!token) {
    const err = new Error('Please sign in first.');
    err.status = 401;
    throw err;
  }
  return authRequest('/api/auth/resend-verification', {
    method: 'POST',
    token,
  });
}

export default {
  getAuthToken,
  getAuthUser,
  setAuthUser,
  setAuthSession,
  clearAuthSession,
  isTokenExpired,
  isSessionInvalidationError,
  subscribeAuthInvalidated,
  notifyAuthInvalidated,
  login,
  register,
  fetchCurrentUser,
  getProfile,
  updateProfile,
  changePassword,
  forgotPassword,
  resetPassword,
  resendVerification,
  logout,
};
