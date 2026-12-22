import axios from 'axios';

function resolveApiBaseUrl() {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL
      ? String(import.meta.env.VITE_API_URL).trim()
      : '';
  return configured ? configured.replace(/\/+$/, '') : '/api';
}

function getStoredAuthToken() {
  if (typeof window === 'undefined') return null;
  try {
    return sessionStorage.getItem('tenzal_token') || localStorage.getItem('tenzal_token');
  } catch {
    try {
      return localStorage.getItem('tenzal_token');
    } catch {
      return null;
    }
  }
}

export function clearStoredAuthSession() {
  try {
    localStorage.removeItem('tenzal_token');
    localStorage.removeItem('tenzal_user');
    localStorage.removeItem('tenzal_refresh_token');
  } catch {
    // Ignore storage errors
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('tenzal_token');
      sessionStorage.removeItem('tenzal_user');
      sessionStorage.removeItem('tenzal_refresh_token');
    }
  } catch {
    // Ignore storage errors
  }
}

const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach JWT bearer token if present
api.interceptors.request.use(
  (config) => {
    const token = getStoredAuthToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: handle 401 session expiration & 403 ACCOUNT_DEACTIVATED invalidation
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const data = error.response?.data;
    const errorCode = data?.code;
    const isDeactivated = status === 403 && errorCode === 'ACCOUNT_DEACTIVATED';
    const isSessionInvalidated = status === 401 || isDeactivated;

    if (isSessionInvalidated) {
      // Clear expired, revoked, or deactivated session (never redirect generic 403 role-denied errors)
      const isAuthRequest =
        error.config?.url?.includes('/auth/login') ||
        error.config?.url?.includes('/auth/register') ||
        error.config?.url?.includes('/auth/forgot-password') ||
        error.config?.url?.includes('/auth/reset-password');

      if (!isAuthRequest) {
        clearStoredAuthSession();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('tenzal:auth-expired'));
          if (window.location.pathname !== '/login') {
            window.location.href = isDeactivated ? '/login?deactivated=true' : '/login?expired=true';
          }
        }
      }
    }

    const fieldErrors = Array.isArray(data?.errors) && data.errors.length > 0 ? data.errors : null;
    const message =
      (fieldErrors ? fieldErrors.join(' ') : null) ||
      data?.message ||
      error.message ||
      'An unexpected error occurred while communicating with the server.';

    const customError = new Error(message);
    customError.status = status;
    customError.code = errorCode;
    customError.errors = fieldErrors;
    customError.data = data;
    return Promise.reject(customError);
  }
);

export default api;
