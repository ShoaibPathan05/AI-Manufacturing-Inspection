import { AlertTriangle, FlaskConical } from 'lucide-react';
import { Button } from '@/components/ui';
import { useDemoMode } from '@/hooks/useDemoMode';

export function DemoDataBanner({
  isBackendOffline,
  contextLabel,
}: {
  isBackendOffline: boolean;
  contextLabel?: string;
}) {
  const { demoPreviewEnabled, setDemoPreviewEnabled } = useDemoMode();

  if (!isBackendOffline) return null;

  return (
    <div
      role="status"
      className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-card border border-warning/25 bg-warning-container/60 px-4 py-3 text-xs text-inverse-surface"
    >
      <div className="flex items-center gap-2.5">
        {demoPreviewEnabled ? (
          <FlaskConical className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        ) : (
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        )}
        <div>
          <span className="font-semibold text-warning">
            {demoPreviewEnabled
              ? 'Synthetic Demo Preview Active (Backend Offline)'
              : 'Live Backend Unavailable'}
          </span>
          <span className="ml-1.5 text-secondary">
            {demoPreviewEnabled
              ? `${contextLabel ?? 'Displayed metrics and previews'} use clearly labeled synthetic demo fixtures — not live factory measurements.`
              : 'Connect the FastAPI backend on port 8000 or enable Demo Preview to inspect interactive layouts.'}
          </span>
        </div>
      </div>

      <Button
        variant="secondary"
        size="sm"
        onClick={() => setDemoPreviewEnabled(!demoPreviewEnabled)}
      >
        {demoPreviewEnabled ? 'Hide Demo Preview' : 'Show Demo Preview'}
      </Button>
    </div>
  );
}
