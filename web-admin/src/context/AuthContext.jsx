import React, { createContext, useContext, useState, useEffect } from 'react';
import authApi from '../api/authApi';
import userApi from '../api/userApi';
import { clearStoredAuthSession } from '../api/client';

const AuthContext = createContext(null);
const STAFF_ROLES = new Set(['admin', 'staff']);

function readStorage(key) {
  try {
    return sessionStorage.getItem(key) || localStorage.getItem(key);
  } catch {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
}

function writeSession(user, token, refreshToken, rememberMe = true) {
  clearStoredAuthSession();
  const targetStorage = rememberMe ? localStorage : sessionStorage;
  try {
    targetStorage.setItem('tenzal_token', token);
    targetStorage.setItem('tenzal_user', JSON.stringify(user));
    if (refreshToken) {
      targetStorage.setItem('tenzal_refresh_token', refreshToken);
    }
  } catch {
    // Fallback to localStorage if sessionStorage unavailable
    localStorage.setItem('tenzal_token', token);
    localStorage.setItem('tenzal_user', JSON.stringify(user));
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const savedUser = readStorage('tenzal_user');
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => readStorage('tenzal_token') || null);
  // Dedicated initialization state so login() submissions NEVER unmount LoginPage
  const [isInitializing, setIsInitializing] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Initialize and verify authentication on app launch
  useEffect(() => {
    let active = true;
    async function initAuth() {
      const storedToken = readStorage('tenzal_token');
      if (storedToken) {
        try {
          const userData = await authApi.getMe();
          if (!active) return;
          const roleLower = String(userData?.role || '').toLowerCase();
          if (!STAFF_ROLES.has(roleLower)) {
            clearStoredAuthSession();
            setUser(null);
            setToken(null);
          } else {
            setUser(userData);
            const target = sessionStorage.getItem('tenzal_token') ? sessionStorage : localStorage;
            try {
              target.setItem('tenzal_user', JSON.stringify(userData));
            } catch {
              // Ignore storage errors
            }
          }
        } catch (err) {
          if (!active) return;
          const isAuthFailure =
            err?.status === 401 || (err?.status === 403 && err?.code === 'ACCOUNT_DEACTIVATED');
          if (isAuthFailure) {
            clearStoredAuthSession();
            setUser(null);
            setToken(null);
          }
          // Preserve cached session on transient network/503 outages instead of logging staff out
        }
      }
      if (active) setIsInitializing(false);
    }

    initAuth();

    const handleAuthExpired = () => {
      setUser(null);
      setToken(null);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('tenzal:auth-expired', handleAuthExpired);
      return () => {
        active = false;
        window.removeEventListener('tenzal:auth-expired', handleAuthExpired);
      };
    }
    return () => {
      active = false;
    };
  }, []);

  const login = async (email, password, { rememberMe = true } = {}) => {
    setIsSubmitting(true);
    try {
      const res = await authApi.login({ email, password });
      const { user: loggedInUser, token: authToken, refresh_token: refreshToken } = res.data;

      // Enforce staff/admin role BEFORE persisting session so guests are never deadlocked
      const roleLower = String(loggedInUser?.role || '').toLowerCase();
      if (!STAFF_ROLES.has(roleLower)) {
        clearStoredAuthSession();
        const roleErr = new Error(
          'Access restricted to authorized resort staff and administrators. Resort guests should sign in via the TENZAL mobile application.'
        );
        roleErr.status = 403;
        roleErr.code = 'ADMIN_PORTAL_ROLE_REQUIRED';
        throw roleErr;
      }

      writeSession(loggedInUser, authToken, refreshToken, rememberMe);
      setToken(authToken);
      setUser(loggedInUser);
      return loggedInUser;
    } finally {
      setIsSubmitting(false);
    }
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Ignore
    } finally {
      clearStoredAuthSession();
      setUser(null);
      setToken(null);
    }
  };

  const updateProfile = async (profileData) => {
    const updated = await userApi.updateProfile(profileData);
    setUser(updated);
    try {
      const target = sessionStorage.getItem('tenzal_token') ? sessionStorage : localStorage;
      target.setItem('tenzal_user', JSON.stringify(updated));
    } catch {
      // Ignore
    }
    return updated;
  };

  const refreshUser = async () => {
    try {
      const freshUser = await authApi.getMe();
      setUser(freshUser);
      try {
        const target = sessionStorage.getItem('tenzal_token') ? sessionStorage : localStorage;
        target.setItem('tenzal_user', JSON.stringify(freshUser));
      } catch {
        // Ignore
      }
      return freshUser;
    } catch {
      return null;
    }
  };

  const value = {
    user,
    token,
    isAuthenticated: Boolean(token && user),
    isLoading: isInitializing,
    isInitializing,
    isSubmitting,
    login,
    logout,
    updateProfile,
    refreshUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;
