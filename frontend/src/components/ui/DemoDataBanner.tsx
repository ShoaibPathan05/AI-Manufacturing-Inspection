import { FlaskConical, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useDemoMode } from '@/hooks/useDemoMode';

export function DemoDataBanner({
  isBackendOffline,
  contextLabel,
}: {
  isBackendOffline: boolean;
  contextLabel?: string;
}) {
  const { isDemoSession } = useAuth();
  const { demoPreviewEnabled } = useDemoMode();

  if (!isBackendOffline && !isDemoSession) return null;

  if (isDemoSession && demoPreviewEnabled) {
    return (
      <div
        role="status"
        className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-card border border-warning/25 bg-warning-container/60 px-4 py-2.5 text-xs text-inverse-surface"
      >
        <div className="flex items-center gap-2.5">
          <FlaskConical className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <div>
            <span className="font-semibold text-warning">DEMO MODE</span>
            <span className="ml-1.5 text-secondary">
              {contextLabel ?? 'Displayed metrics and records'} use isolated sample fixtures —
              separate from real production workspaces.
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/login?mode=signup"
            className="font-semibold text-primary hover:underline"
          >
            Create Clean Account →
          </Link>
        </div>
      </div>
    );
  }

  // Real authenticated workspace when backend is offline: show subtle non-intrusive notice only if desired,
  // never displaying "Synthetic Demo Preview Active (Backend Offline)".
  if (isBackendOffline && !demoPreviewEnabled) {
    return (
      <div
        role="status"
        className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-card border border-outline-subtle bg-surface-container/60 px-4 py-2.5 text-xs text-secondary"
      >
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Local isolated workspace active. Connect the INSPECTRA FastAPI backend to sync{' '}
            {contextLabel?.toLowerCase() ?? 'records'} with live plant storage and AI models.
          </span>
        </div>
      </div>
    );
  }

  return null;
}
