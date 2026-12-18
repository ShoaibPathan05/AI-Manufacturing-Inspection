import { Suspense, type ReactNode } from 'react';
import { InspectraLogo, LoadingSkeleton } from '@/components/ui';

export function RouteSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface p-6">
          <div className="mx-auto max-w-5xl space-y-6 pt-10">
            <div className="flex items-center justify-between border-b border-outline-subtle pb-4">
              <InspectraLogo showTagline />
              <span className="font-mono text-xs text-secondary">Loading workstation module...</span>
            </div>
            <LoadingSkeleton lines={4} />
            <LoadingSkeleton lines={6} />
          </div>
        </div>
      }
    >
      {children}
    </Suspense>
  );
}
