/**
 * Shared Authentication Context for TENZAL Luxury Resort Mobile App
 *
 * Single source of truth for authentication state across all mobile screens
 * (Home, Rooms, RoomBooking, BookingConfirmation, FoodMenu, Profile, Plan My Day).
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  getAuthToken,
  getAuthUser,
  clearAuthSession,
  isTokenExpired,
  isSessionInvalidationError,
  subscribeAuthInvalidated,
  login as loginApi,
  register as registerApi,
  logout as logoutApi,
  fetchCurrentUser,
  getProfile as getProfileApi,
  updateProfile as updateProfileApi,
  changePassword as changePasswordApi,
  forgotPassword as forgotPasswordApi,
  resetPassword as resetPasswordApi,
  resendVerification as resendVerificationApi,
} from '../services/authStorage';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [authNotice, setAuthNotice] = useState('');

  // Restore and validate stored session safely on app startup
  useEffect(() => {
    let mounted = true;

    async function restoreSession() {
      try {
        const storedToken = await getAuthToken();
        const storedUser = await getAuthUser();

        if (!storedToken) {
          return;
        }

        if (isTokenExpired(storedToken)) {
          await clearAuthSession();
          if (mounted) {
            setToken(null);
            setUser(null);
          }
          return;
        }

        // Hydrate immediately from cached user while validating with backend
        if (mounted) {
          setToken(storedToken);
          setUser(storedUser);
        }

        try {
          const verifiedUser = await fetchCurrentUser(storedToken);
          if (mounted && verifiedUser) {
            setUser(verifiedUser);
          }
        } catch (verifyErr) {
          // If backend explicitly rejected token (401 revoked/expired or 403 ACCOUNT_DEACTIVATED),
          // authStorage already cleared storage; sync React state to signed out.
          if (isSessionInvalidationError(verifyErr)) {
            await clearAuthSession();
            if (mounted) {
              const isDeactivated =
                verifyErr?.status === 403 &&
                (verifyErr?.code === 'ACCOUNT_DEACTIVATED' || verifyErr?.data?.code === 'ACCOUNT_DEACTIVATED');
              setToken(null);
              setUser(null);
              setAuthNotice(
                isDeactivated
                  ? 'Your account has been deactivated. Please contact resort management.'
                  : 'Your session expired or was invalidated. Please sign in again.'
              );
            }
          }
          // Network/offline errors preserve non-expired cached session gracefully
        }
      } catch {
        // Ignore storage read failures on startup
      } finally {
        if (mounted) {
          setIsRestoring(false);
        }
      }
    }

    restoreSession();

    const unsubscribe = subscribeAuthInvalidated((reason) => {
      if (!mounted) return;
      setToken(null);
      setUser(null);
      if (reason === 'PASSWORD_CHANGED') {
        setAuthNotice('Password updated. Please sign in with your new password.');
      } else if (reason === 'ACCOUNT_DEACTIVATED') {
        setAuthNotice('Your account has been deactivated. Please contact resort management.');
      } else {
        setAuthNotice('Your session has expired. Please sign in again.');
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const result = await loginApi({ email, password });
    setToken(result.token);
    setUser(result.user);
    setAuthNotice('');
    return result;
  }, []);

  const register = useCallback(async ({ name, email, phone, password, country, address }) => {
    const result = await registerApi({ name, email, phone, password, country, address });
    setToken(result.token);
    setUser(result.user);
    setAuthNotice('');
    return result;
  }, []);

  const logout = useCallback(async () => {
    await logoutApi();
    setToken(null);
    setUser(null);
    setAuthNotice('');
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!token) return null;
    const freshProfile = await getProfileApi(token);
    if (freshProfile) {
      setUser(freshProfile);
    }
    return freshProfile;
  }, [token]);

  const updateProfile = useCallback(
    async (profileData) => {
      const updated = await updateProfileApi(profileData, token);
      if (updated) {
        setUser(updated);
      }
      return updated;
    },
    [token]
  );

  const changePassword = useCallback(
    async (passwords) => {
      return changePasswordApi(passwords, token);
    },
    [token]
  );

  const forgotPassword = useCallback(async (email) => {
    return forgotPasswordApi(email);
  }, []);

  const resetPassword = useCallback(async (payload) => {
    return resetPasswordApi(payload);
  }, []);

  const resendVerification = useCallback(async () => {
    return resendVerificationApi(token);
  }, [token]);

  const handleUnauthorized = useCallback(async (message = 'Your session has expired. Please sign in again.') => {
    await clearAuthSession();
    setToken(null);
    setUser(null);
    setAuthNotice(message);
  }, []);

  const clearAuthNotice = useCallback(() => {
    setAuthNotice('');
  }, []);

  const value = {
    user,
    token,
    isAuthenticated: Boolean(token && user),
    isRestoring,
    authNotice,
    clearAuthNotice,
    login,
    register,
    logout,
    refreshProfile,
    updateProfile,
    changePassword,
    forgotPassword,
    resetPassword,
    resendVerification,
    handleUnauthorized,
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
