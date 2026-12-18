import { createContext, useContext } from 'react';

export interface DemoModeContextValue {
  demoPreviewEnabled: boolean;
  setDemoPreviewEnabled: (enabled: boolean) => void;
}

export const DemoModeContext = createContext<DemoModeContextValue | null>(null);

export function useDemoMode(): DemoModeContextValue {
  const ctx = useContext(DemoModeContext);
  if (!ctx) {
    throw new Error('useDemoMode must be used within a DemoModeProvider');
  }
  return ctx;
}
