import { Camera, Info, RefreshCw, Sliders, VideoOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppShell, PageHeader } from '@/components/layout';
import { Button, Card } from '@/components/ui';

interface DetectedDevice {
  deviceId: string;
  label: string;
}

export function CameraSettingsPage() {
  const [devices, setDevices] = useState<DetectedDevice[]>([]);
  const [checking, setChecking] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  const scanLocalCameras = async () => {
    setChecking(true);
    setDeviceError(null);
    if (!navigator.mediaDevices?.enumerateDevices) {
      setDeviceError('Browser media device enumeration is not supported in this environment.');
      setChecking(false);
      return;
    }

    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = list
        .filter((d) => d.kind === 'videoinput')
        .map((d, index) => ({
          deviceId: d.deviceId || `cam-${index + 1}`,
          label: d.label || `Station Camera #${index + 1} (grant browser permission to view label)`,
        }));
      setDevices(videoInputs);
    } catch (err) {
      setDeviceError(err instanceof Error ? err.message : 'Unable to enumerate camera devices.');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    scanLocalCameras();
  }, []);

  return (
    <AppShell
      title="Camera & Line Configuration"
      breadcrumbs={[
        { label: 'Overview', to: '/dashboard' },
        { label: 'Settings', to: '/settings/quality-rules' },
        { label: 'Cameras' },
      ]}
    >
      <PageHeader
        title="Station Cameras & Production Lines"
        description="Inspect local browser camera readiness and review advanced IP/RTSP integration status."
        actions={
          <>
            <Link to="/settings/quality-rules">
              <Button variant="secondary">
                <Sliders className="h-4 w-4" aria-hidden="true" />
                <span>Quality Rules</span>
              </Button>
            </Link>
            <Link to="/inspections/new">
              <Button variant="primary">
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>Open Scan Station</span>
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-inverse-surface">
                Local Browser Cameras (getUserMedia)
              </h2>
              <p className="mt-0.5 text-xs text-secondary">
                Detected video input devices available to the Continuous Scan webcam tab.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={scanLocalCameras} disabled={checking}>
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          </div>

          <div className="mt-4">
            {deviceError ? (
              <div className="rounded-xl border border-warning/25 bg-warning-container/50 p-3 text-xs text-warning">
                {deviceError}
              </div>
            ) : devices.length === 0 ? (
              <div className="flex items-center gap-3 rounded-xl border border-outline-subtle bg-surface p-4 text-xs text-secondary">
                <VideoOff className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>
                  No local video input devices detected. You can still upload product images on
                  Continuous Scan.
                </span>
              </div>
            ) : (
              <ul className="space-y-2">
                {devices.map((dev) => (
                  <li
                    key={dev.deviceId}
                    className="flex items-center justify-between rounded-xl border border-outline-subtle bg-surface px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-medium text-inverse-surface">{dev.label}</span>
                    <span className="rounded-pill bg-secondary-container px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                      Detected
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card className="p-6">
          <h2 className="font-display text-base font-semibold text-inverse-surface">
            Industrial IP / RTSP Camera Fleet
          </h2>
          <p className="mt-1 text-xs text-secondary">
            Dedicated IP/RTSP camera endpoints are marked as an advanced post-MVP integration in
            the OptiGrade API v1 contract.
          </p>

          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-primary/20 bg-secondary-container/45 p-3.5 text-xs text-primary">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Camera credentials and RTSP secrets are never stored in browser state or plaintext UI
              fields. Use browser webcam capture or image upload for hackathon inspection demos.
            </span>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
