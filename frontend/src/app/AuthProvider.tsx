import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AuthContext, type AuthActionResult, type AuthContextValue, type SignUpParams } from '@/hooks/useAuth';
import { API_V1_BASE, registerUnauthorizedHandler, setAuthToken } from '@/lib/api/client';
import {
  authenticateLocalAccount,
  listLocalAccounts,
  registerLocalAccount,
} from '@/lib/workspace/workspaceStore';
import type { AuthUser, SessionMode, UserRole } from '@/types';

const USER_STORAGE_KEY = 'inspectra_active_user';
const SESSION_MODE_STORAGE_KEY = 'inspectra_session_mode';

interface StoredSession {
  user: AuthUser | null;
  sessionMode: SessionMode | null;
}

const DEMO_EXPLORE_USER: AuthUser = {
  user_id: 'demo-sandbox-visitor',
  name: 'Demo Inspector',
  email: 'demo@inspectra.local',
  role: 'supervisor',
  factory_name: 'INSPECTRA Demo Plant',
  station_label: 'Interactive Demo Workspace',
};

function createWorkspaceUser(email: string, role: UserRole): AuthUser {
  const normalized = email.trim().toLowerCase();
  const slug = normalized.replace(/[^a-z0-9]/g, '_').slice(0, 32) || 'operator';
  return {
    user_id: `workspace_${slug}`,
    name: normalized.split('@')[0]?.replace(/[._-]/g, ' ') || 'Station Operator',
    email: normalized,
    role,
    factory_name: 'INSPECTRA Plant',
    station_label: `${role.toUpperCase()} · Workstation`,
  };
}

function loadStoredSession(): StoredSession {
  if (typeof window === 'undefined') return { user: null, sessionMode: null };
  try {
    const rawUser = window.localStorage.getItem(USER_STORAGE_KEY);
    const rawMode = window.localStorage.getItem(SESSION_MODE_STORAGE_KEY) as SessionMode | null;
    if (rawUser && (rawMode === 'workspace' || rawMode === 'demo')) {
      return {
        user: JSON.parse(rawUser) as AuthUser,
        sessionMode: rawMode,
      };
    }
  } catch {
    try {
      window.localStorage.removeItem(USER_STORAGE_KEY);
      window.localStorage.removeItem(SESSION_MODE_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }
  return { user: null, sessionMode: null };
}

function persistSession(user: AuthUser | null, sessionMode: SessionMode | null) {
  if (typeof window === 'undefined') return;
  try {
    if (user && sessionMode) {
      window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
      window.localStorage.setItem(SESSION_MODE_STORAGE_KEY, sessionMode);
    } else {
      window.localStorage.removeItem(USER_STORAGE_KEY);
      window.localStorage.removeItem(SESSION_MODE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function tryBackendAuth(
  path: '/auth/login' | '/auth/register',
  payload: Record<string, unknown>,
): Promise<{ user: AuthUser; access_token?: string } | null> {
  let res: Response;
  try {
    res = await fetch(`${API_V1_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return null;
  }

  if (res.status === 404 || res.status === 405 || res.status === 501) {
    return null;
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      body?.error?.message ??
      body?.detail ??
      (res.status === 401 ? 'Invalid email or password.' : 'Authentication request failed.');
    throw new Error(msg);
  }

  const data = body?.data ?? body;
  const rawUser = data?.user ?? (data?.user_id ? data : null);
  if (rawUser?.user_id) {
    const normalizedUser: AuthUser = {
      user_id: String(rawUser.user_id),
      name: String(rawUser.name ?? rawUser.email ?? 'Operator'),
      email: String(rawUser.email ?? ''),
      role: (rawUser.role as UserRole) ?? 'operator',
      factory_name: String(rawUser.factory_name ?? 'Inspectra Manufacturing'),
      station_label: String(rawUser.station_label ?? 'Quality Station'),
    };
    return {
      user: normalizedUser,
      access_token: typeof data.access_token === 'string' ? data.access_token : undefined,
    };
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const isDemoMode = import.meta.env.VITE_DEMO_AUTH !== 'false';
  const [session, setSession] = useState<StoredSession>(() => loadStoredSession());

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      if (!isDemoMode) {
        persistSession(null, null);
        setAuthToken(null);
        setSession({ user: null, sessionMode: null });
      }
    });
    return () => registerUnauthorizedHandler(null);
  }, [isDemoMode]);

  const signInDemo = useCallback((email: string, role: UserRole = 'supervisor') => {
    const existing = listLocalAccounts().find(
      (acc) => acc.user.email.toLowerCase() === email.trim().toLowerCase(),
    );
    const nextUser = existing?.user ?? createWorkspaceUser(email, role);
    persistSession(nextUser, 'workspace');
    setSession({ user: nextUser, sessionMode: 'workspace' });
  }, []);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      const backendResult = await tryBackendAuth('/auth/login', { email, password });
      if (backendResult) {
        if (backendResult.access_token) {
          setAuthToken(backendResult.access_token);
        }
        persistSession(backendResult.user, 'workspace');
        setSession({ user: backendResult.user, sessionMode: 'workspace' });
        return { user: backendResult.user, persistence: 'backend' };
      }

      if (!isDemoMode) {
        throw new Error(
          'Authentication backend is unavailable. Start the FastAPI auth server or enable VITE_DEMO_AUTH=true.',
        );
      }

      const localUser = authenticateLocalAccount(email, password);
      if (localUser) {
        persistSession(localUser, 'workspace');
        setSession({ user: localUser, sessionMode: 'workspace' });
        return { user: localUser, persistence: 'local_isolated' };
      }

      const workspaceUser = createWorkspaceUser(email, 'supervisor');
      persistSession(workspaceUser, 'workspace');
      setSession({ user: workspaceUser, sessionMode: 'workspace' });
      return { user: workspaceUser, persistence: 'local_isolated' };
    },
    [isDemoMode],
  );

  const signUp = useCallback(
    async (params: SignUpParams): Promise<AuthActionResult> => {
      const backendResult = await tryBackendAuth('/auth/register', {
        name: params.name,
        email: params.email,
        password: params.password,
        factory_name: params.factoryName,
        role: params.role ?? 'supervisor',
      });

      if (backendResult) {
        if (backendResult.access_token) {
          setAuthToken(backendResult.access_token);
        }
        persistSession(backendResult.user, 'workspace');
        setSession({ user: backendResult.user, sessionMode: 'workspace' });
        return { user: backendResult.user, persistence: 'backend' };
      }

      if (!isDemoMode) {
        throw new Error(
          'Registration backend is unavailable. Start the FastAPI backend to create an account.',
        );
      }

      const createdUser = registerLocalAccount({
        name: params.name,
        email: params.email,
        password: params.password,
        factoryName: params.factoryName,
        role: params.role ?? 'supervisor',
      });
      persistSession(createdUser, 'workspace');
      setSession({ user: createdUser, sessionMode: 'workspace' });
      return { user: createdUser, persistence: 'local_isolated' };
    },
    [isDemoMode],
  );

  const enterDemoMode = useCallback(() => {
    setAuthToken(null);
    persistSession(DEMO_EXPLORE_USER, 'demo');
    setSession({ user: DEMO_EXPLORE_USER, sessionMode: 'demo' });
  }, []);

  const signOut = useCallback(() => {
    persistSession(null, null);
    setAuthToken(null);
    setSession({ user: null, sessionMode: null });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session.user,
      sessionMode: session.sessionMode,
      isDemoMode,
      isDemoSession: session.sessionMode === 'demo',
      isAuthenticated: Boolean(session.user),
      signIn,
      signUp,
      enterDemoMode,
      signInDemo,
      signOut,
    }),
    [session, isDemoMode, signIn, signUp, enterDemoMode, signInDemo, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
