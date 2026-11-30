/**
 * Mobile API Client for Customer Mobile Application
 * TENZAL Luxury Resort - User Management & About Us Module | Student ID: 22CIS0274
 */

const BASE_URL = process.env.API_URL || 'http://10.0.2.2:5000/api'; // Android Emulator localhost bridge or LAN IP

let tokenStore = null;

export const setAuthToken = (token) => {
  tokenStore = token;
};

export const getAuthToken = () => tokenStore;

async function request(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(tokenStore ? { Authorization: `Bearer ${tokenStore}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Mobile network request failed.');
  }
  return data;
}

export const mobileAuthApi = {
  login: async (email, password) => {
    const res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (res.data?.token) {
      setAuthToken(res.data.token);
    }
    return res.data;
  },

  register: async (userData) => {
    const res = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
    if (res.data?.token) {
      setAuthToken(res.data.token);
    }
    return res.data;
  },

  getProfile: async () => {
    const res = await request('/users/profile');
    return res.data;
  },

  updateProfile: async (profileData) => {
    const res = await request('/users/profile', {
      method: 'PUT',
      body: JSON.stringify(profileData),
    });
    return res.data;
  },

  changePassword: async (passwords) => {
    const res = await request('/users/change-password', {
      method: 'PUT',
      body: JSON.stringify(passwords),
    });
    return res;
  },

  getAboutUs: async () => {
    const res = await request('/about');
    return res.data;
  },

  logout: () => {
    tokenStore = null;
  },
};

export default mobileAuthApi;
