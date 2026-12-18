import { createContext, useContext } from 'react';
import type { AuthUser, UserRole } from '@/types';

export interface AuthContextValue {
  user: AuthUser | null;
  isDemoMode: boolean;
  isAuthenticated: boolean;
  signInDemo: (email: string, role?: UserRole) => void;
  signOut: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
