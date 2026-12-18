import type { ReactNode } from 'react';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';
import { Button } from './Button';
import { Card } from './Card';

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-container text-secondary">
        {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
      </div>
      <h3 className="mt-4 font-display text-base font-semibold text-inverse-surface">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-secondary">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </Card>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  requestId,
  onRetry,
}: {
  title?: string;
  message: string;
  requestId?: string;
  onRetry?: () => void;
}) {
  return (
    <Card className="border-error/25 bg-error-container/30 p-5">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-sm font-semibold text-error">{title}</h3>
          <p className="mt-1 text-sm text-inverse-surface">{message}</p>
          {requestId ? (
            <p className="mt-1 font-mono text-xs text-secondary">
              Support Request ID: {requestId}
            </p>
          ) : null}
          {onRetry ? (
            <div className="mt-3">
              <Button variant="secondary" size="sm" onClick={onRetry}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

export function LoadingSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <Card className="space-y-3 p-5" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className={`h-4 animate-pulse rounded-md bg-surface-container ${
            idx === 0 ? 'w-1/3' : idx === lines - 1 ? 'w-2/3' : 'w-full'
          }`}
        />
      ))}
    </Card>
  );
}
