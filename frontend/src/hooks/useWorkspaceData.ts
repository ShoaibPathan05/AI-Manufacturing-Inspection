import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useDemoMode } from '@/hooks/useDemoMode';
import {
  computeWorkspaceAnalytics,
  computeWorkspaceOverview,
  loadWorkspaceData,
  WORKSPACE_UPDATED_EVENT,
} from '@/lib/workspace/workspaceStore';

/**
 * Provides isolated fallback workspace data when the backend API is unreachable:
 * - Demo session: isolated demo sandbox seeded with sample data.
 * - Authenticated user workspace: isolated per-user storage starting empty.
 * - Unauthenticated test mounts: honors DemoModeProvider flag.
 */
export function useWorkspaceFallback(isBackendOffline: boolean, revision = 0) {
  const { user, sessionMode, isDemoSession } = useAuth();
  const { demoPreviewEnabled } = useDemoMode();
  const [storeTick, setStoreTick] = useState(0);

  useEffect(() => {
    const handleUpdate = () => setStoreTick((t) => t + 1);
    window.addEventListener(WORKSPACE_UPDATED_EVENT, handleUpdate);
    return () => {
      window.removeEventListener(WORKSPACE_UPDATED_EVENT, handleUpdate);
    };
  }, []);

  return useMemo(() => {
    void revision;
    void storeTick;
    if (!isBackendOffline) {
      return {
        active: false,
        isDemo: false,
        workspace: null,
        overview: null,
        analytics: null,
      };
    }

    if (sessionMode === 'workspace') {
      const ws = loadWorkspaceData(user?.user_id, false);
      return {
        active: true,
        isDemo: false,
        workspace: ws,
        overview: computeWorkspaceOverview(ws.inspections),
        analytics: computeWorkspaceAnalytics(ws.inspections),
      };
    }

    if (isDemoSession || (sessionMode === null && demoPreviewEnabled)) {
      const ws = loadWorkspaceData(undefined, true);
      return {
        active: true,
        isDemo: true,
        workspace: ws,
        overview: computeWorkspaceOverview(ws.inspections),
        analytics: computeWorkspaceAnalytics(ws.inspections),
      };
    }

    return {
      active: false,
      isDemo: false,
      workspace: null,
      overview: null,
      analytics: null,
    };
  }, [isBackendOffline, sessionMode, isDemoSession, user?.user_id, demoPreviewEnabled, revision, storeTick]);
}
