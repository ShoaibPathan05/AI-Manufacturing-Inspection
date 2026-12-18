import { useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { DemoModeContext } from '@/hooks/useDemoMode';

const STORAGE_KEY = 'inspectra_demo_preview';

export function DemoModeProvider({ children }: { children: ReactNode }) {
  const { sessionMode } = useAuth();
  const [standalonePreview, setStandalonePreview] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const setDemoPreviewEnabled = (enabled: boolean) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch {
      // ignore
    }
    setStandalonePreview(enabled);
  };

  // Strict data isolation:
  // - Demo session: always shows isolated synthetic demo fixtures.
  // - Authenticated user workspace: NEVER falls back to synthetic demo fixtures.
  // - Unauthenticated unit-test mount (sessionMode === null): respects standalonePreview.
  const demoPreviewEnabled = useMemo(() => {
    if (sessionMode === 'demo') return true;
    if (sessionMode === 'workspace') return false;
    return standalonePreview;
  }, [sessionMode, standalonePreview]);

  return (
    <DemoModeContext.Provider value={{ demoPreviewEnabled, setDemoPreviewEnabled }}>
      {children}
    </DemoModeContext.Provider>
  );
}
