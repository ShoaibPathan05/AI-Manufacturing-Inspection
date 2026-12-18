import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AuthContext, type AuthContextValue } from '@/hooks/useAuth';
import { registerUnauthorizedHandler, setAuthToken } from '@/lib/api/client';
import type { AuthUser, UserRole } from '@/types';

const DEMO_USER_STORAGE_KEY = 'optigrade_demo_user';

const DEFAULT_DEMO_USER: AuthUser = {
  user_id: '00000000-0000-0000-0000-000000000001',
  name: 'Elena Vance',
  email: 'elena.vance@purepacklabs.com',
  role: 'supervisor',
  factory_name: 'PurePack Labs',
  station_label: 'QA Lead · Plant 04',
};

function loadStoredUser(isDemoMode: boolean): AuthUser | null {
  if (typeof window === 'undefined') return isDemoMode ? DEFAULT_DEMO_USER : null;
  const raw = window.localStorage.getItem(DEMO_USER_STORAGE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as AuthUser;
    } catch {
      window.localStorage.removeItem(DEMO_USER_STORAGE_KEY);
    }
  }
  return isDemoMode ? DEFAULT_DEMO_USER : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const isDemoMode = import.meta.env.VITE_DEMO_AUTH !== 'false';
  const [user, setUser] = useState<AuthUser | null>(() => loadStoredUser(isDemoMode));

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      if (!isDemoMode) {
        window.localStorage.removeItem(DEMO_USER_STORAGE_KEY);
        setAuthToken(null);
        setUser(null);
      }
    });
    return () => registerUnauthorizedHandler(null);
  }, [isDemoMode]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isDemoMode,
      isAuthenticated: Boolean(user),
      signInDemo: (email: string, role: UserRole = 'supervisor') => {
        const nextUser: AuthUser = {
          ...DEFAULT_DEMO_USER,
          email,
          role,
        };
        window.localStorage.setItem(DEMO_USER_STORAGE_KEY, JSON.stringify(nextUser));
        setUser(nextUser);
      },
      signOut: () => {
        window.localStorage.removeItem(DEMO_USER_STORAGE_KEY);
        setAuthToken(null);
        setUser(null);
      },
    }),
    [user, isDemoMode],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
