import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import type { UserRole } from '@/types';
import { AppShell } from '@/components/layout';
import { Card } from '@/components/ui';

export function RequireAuth() {
  const { isAuthenticated, isDemoSession } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  // Keep demo visitors inside the /demo/* sandbox instead of mixing with authenticated routes
  if (isDemoSession && !location.pathname.startsWith('/demo')) {
    return <Navigate to="/demo/dashboard" replace />;
  }

  return <Outlet />;
}

export function RequireDemoSession() {
  const { isDemoSession, enterDemoMode } = useAuth();

  useEffect(() => {
    if (!isDemoSession) {
      enterDemoMode();
    }
  }, [isDemoSession, enterDemoMode]);

  return <Outlet />;
}

export function RequireRole({
  allowedRoles,
  title,
}: {
  allowedRoles: UserRole[];
  title: string;
}) {
  const { user } = useAuth();

  if (!user || !allowedRoles.includes(user.role)) {
    return (
      <AppShell title={title}>
        <Card className="p-6">
          <h2 className="font-display text-lg font-semibold text-error">Permission Denied</h2>
          <p className="mt-1 text-sm text-secondary">
            Your current role (<span className="font-mono">{user?.role ?? 'guest'}</span>) does not
            have access to this station configuration area.
          </p>
        </Card>
      </AppShell>
    );
  }

  return <Outlet />;
}
