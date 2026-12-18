import { useState, type ReactNode } from 'react';
import { DemoModeContext } from '@/hooks/useDemoMode';

const STORAGE_KEY = 'optigrade_demo_preview';

export function DemoModeProvider({ children }: { children: ReactNode }) {
  const [demoPreviewEnabled, setDemoPreviewEnabledState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  });

  const setDemoPreviewEnabled = (enabled: boolean) => {
    window.localStorage.setItem(STORAGE_KEY, String(enabled));
    setDemoPreviewEnabledState(enabled);
  };

  return (
    <DemoModeContext.Provider value={{ demoPreviewEnabled, setDemoPreviewEnabled }}>
      {children}
    </DemoModeContext.Provider>
  );
}
