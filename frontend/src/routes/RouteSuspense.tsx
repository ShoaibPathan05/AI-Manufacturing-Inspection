import { Suspense, type ReactNode } from 'react';
import { LoadingSkeleton } from '@/components/ui';

export function RouteSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface p-6">
          <div className="mx-auto max-w-5xl space-y-4 pt-10">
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
