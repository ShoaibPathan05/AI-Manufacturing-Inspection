import { Camera, RefreshCw, VideoOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui';

export function CameraCapture({
  onCapture,
  disabled = false,
}: {
  onCapture: (file: File) => void;
  disabled?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<'idle' | 'active' | 'denied' | 'unavailable'>('idle');
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  const stopStream = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  };

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unavailable');
      setErrorDetail('Browser camera API (getUserMedia) is not supported on this station.');
      return;
    }

    stopStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setStatus('active');
      setErrorDetail(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Camera permission denied or device busy.';
      setStatus('denied');
      setErrorDetail(message);
    }
  };

  useEffect(() => {
    return () => stopStream();
  }, []);

  const captureSnapshot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const capturedFile = new File([blob], `webcam-capture-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        onCapture(capturedFile);
      },
      'image/jpeg',
      0.92,
    );
  };

  return (
    <div className="space-y-3">
      {status === 'active' ? (
        <div className="overflow-hidden rounded-xl border border-outline-subtle bg-inverse-surface">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="aspect-[16/10] w-full object-contain"
          />
        </div>
      ) : (
        <div className="flex aspect-[16/10] flex-col items-center justify-center rounded-xl border border-outline-subtle bg-surface-container/70 px-6 text-center">
          <VideoOff className="h-8 w-8 text-secondary" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-semibold text-inverse-surface">
            {status === 'idle'
              ? 'Webcam feed not started'
              : 'Camera feed unavailable'}
          </p>
          <p className="mt-1 max-w-sm text-xs text-secondary">
            {errorDetail ??
              'Click "Enable Webcam" to connect a local station camera, or switch to Demo Preview / Image Upload.'}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {status !== 'active' ? (
          <Button variant="secondary" size="sm" onClick={startCamera}>
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Enable Webcam</span>
          </Button>
        ) : (
          <>
            <Button variant="primary" size="sm" onClick={captureSnapshot} disabled={disabled}>
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{disabled ? 'Inspection Running...' : 'Capture & Inspect Frame'}</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={startCamera}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reconnect</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                stopStream();
                setStatus('idle');
              }}
            >
              Stop Camera
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
