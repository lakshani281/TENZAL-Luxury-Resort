import api, { clearStoredAuthSession } from './client';

export const authApi = {
  login: async (credentials) => {
    const res = await api.post('/auth/login', credentials);
    return res.data;
  },

  register: async (userData) => {
    const res = await api.post('/auth/register', userData);
    return res.data;
  },

  logout: async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Continue clearing local tokens even on network failure
    } finally {
      clearStoredAuthSession();
    }
  },

  getMe: async () => {
    const res = await api.get('/auth/me');
    return res.data.data;
  },

  refresh: async (refreshToken) => {
    const res = await api.post('/auth/refresh', refreshToken ? { refresh_token: refreshToken } : {});
    return res.data;
  },

  changePassword: async (passwords) => {
    const res = await api.put('/users/change-password', passwords);
    return res.data;
  },

  forgotPassword: async (email) => {
    const res = await api.post('/auth/forgot-password', { email });
    return res.data;
  },

  resetPassword: async ({ token, newPassword, confirmPassword }) => {
    const res = await api.post('/auth/reset-password', { token, newPassword, confirmPassword });
    return res.data;
  },
};

export default authApi;
