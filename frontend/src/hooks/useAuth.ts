import { createContext, useContext } from 'react';
import type { AuthUser, SessionMode, UserRole } from '@/types';

export interface SignUpParams {
  name: string;
  email: string;
  password: string;
  factoryName: string;
  role?: UserRole;
}

export interface AuthActionResult {
  user: AuthUser;
  persistence: 'backend' | 'local_isolated';
}

export interface AuthContextValue {
  user: AuthUser | null;
  sessionMode: SessionMode | null;
  isDemoMode: boolean;
  isDemoSession: boolean;
  isAuthenticated: boolean;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (params: SignUpParams) => Promise<AuthActionResult>;
  enterDemoMode: () => void;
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
