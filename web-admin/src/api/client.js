import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach JWT bearer token if present
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('tenzal_token');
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
    const errorCode = error.response?.data?.code;
    const isDeactivated = status === 403 && errorCode === 'ACCOUNT_DEACTIVATED';
    const isSessionInvalidated = status === 401 || isDeactivated;

    if (isSessionInvalidated) {
      // Clear expired, revoked, or deactivated session (never redirect generic 403 role-denied errors)
      const isAuthRequest =
        error.config?.url?.includes('/auth/login') || error.config?.url?.includes('/auth/register');
      if (!isAuthRequest) {
        localStorage.removeItem('tenzal_token');
        localStorage.removeItem('tenzal_user');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('tenzal:auth-expired'));
          if (window.location.pathname !== '/login') {
            window.location.href = isDeactivated ? '/login?deactivated=true' : '/login?expired=true';
          }
        }
      }
    }

    const message =
      error.response?.data?.message ||
      error.message ||
      'An unexpected error occurred while communicating with the server.';

    const customError = new Error(message);
    customError.status = status;
    customError.code = errorCode;
    customError.data = error.response?.data;
    return Promise.reject(customError);
  }
);

export default api;
