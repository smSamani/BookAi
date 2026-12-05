import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiError, type StaffPrincipal } from '../api/client';
import type { StaffPermissionId } from '../../shared/contracts/index';

interface StaffAuthContextValue {
  principal: StaffPrincipal | null;
  loading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (permission: StaffPermissionId) => boolean;
}

const StaffAuthContext = createContext<StaffAuthContextValue | undefined>(undefined);

export const StaffAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [principal, setPrincipal] = useState<StaffPrincipal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCurrentUser = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.staffMe();
      setPrincipal(response.staff);
      setError(null);
    } catch (candidate) {
      if (!(candidate instanceof ApiError) || ![401, 503].includes(candidate.status)) {
        setError(candidate instanceof Error ? candidate.message : 'Staff authentication is unavailable.');
      }
      setPrincipal(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCurrentUser();
    const onUnauthorized = () => {
      setPrincipal(null);
      setError('Your staff session has expired.');
    };
    window.addEventListener('ifixnow:staff-unauthorized', onUnauthorized);
    return () => window.removeEventListener('ifixnow:staff-unauthorized', onUnauthorized);
  }, [loadCurrentUser]);

  const login = useCallback(async (email: string, password: string) => {
    setError(null);
    const response = await api.staffLogin({ email, password });
    setPrincipal(response.staff);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.staffLogout();
    } finally {
      setPrincipal(null);
    }
  }, []);

  const value = useMemo<StaffAuthContextValue>(() => ({
    principal,
    loading,
    error,
    login,
    logout,
    hasPermission: (permission: StaffPermissionId) => Boolean(principal?.permissions.includes(permission)),
  }), [principal, loading, error, login, logout]);

  return <StaffAuthContext.Provider value={value}>{children}</StaffAuthContext.Provider>;
};

export const useStaffAuth = () => {
  const context = useContext(StaffAuthContext);
  if (!context) throw new Error('useStaffAuth must be used within StaffAuthProvider');
  return context;
};
