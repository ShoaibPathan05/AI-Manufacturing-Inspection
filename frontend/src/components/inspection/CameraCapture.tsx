import {
  Activity,
  AlertCircle,
  Camera,
  CheckCircle2,
  Cpu,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  VideoOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, DecisionBadge } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useBackendHealth } from '@/hooks/useHealth';
import { useScanBeamAnimation } from '@/lib/animations/gsapMotion';
import {
  analyzeVideoFrame,
  captureHighResBlob,
  createInitialTrackerState,
  signatureDistance,
  type ProductTrackerState,
  type TrackingStage,
} from '@/lib/inspection/liveCameraTracker';
import { runMultiImageInspectionPipeline } from '@/lib/inspection/multiImagePipeline';
import type { BBox, Inspection, Product } from '@/types';

type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'starting'
  | 'active'
  | 'denied'
  | 'not_found'
  | 'in_use'
  | 'insecure'
  | 'unavailable'
  | 'interrupted';

type PermissionStateLabel = 'prompt' | 'granted' | 'denied' | 'unsupported';

interface CapturedPreview {
  id: string;
  file: File;
  url: string;
}

const STAGE_PROGRESS_STEPS: Array<{ key: TrackingStage; label: string }> = [
  { key: 'product_detected', label: 'Detecting Product' },
  { key: 'analysing_references', label: 'Analysing' },
  { key: 'detecting_defects', label: 'Evaluating' },
  { key: 'inspection_complete', label: 'Completed' },
];

const STAGE_LABELS: Record<TrackingStage, string> = {
  idle: 'Camera Ready',
  waiting_for_product: 'Waiting for Product',
  product_detected: 'Product Detected',
  tracking_product: 'Product Tracking',
  analysing_references: 'Analysing Product',
  detecting_defects: 'Analysing Product',
  calculating_score: 'Analysing Product',
  inspection_complete: 'Inspection Completed',
  backend_unavailable: 'Inspection Completed (AI Backend Offline)',
};

export function CameraCapture({
  onInspectCaptures,
  onLiveInspectionCreated,
  onCapture,
  onStageChange,
  activeProductProfile,
  disabled = false,
  enableContinuousTracking = true,
  autoShowDeviceSelector = true,
}: {
  onInspectCaptures?: (files: File[]) => void;
  onLiveInspectionCreated?: (inspection: Inspection) => void;
  onCapture?: (file: File) => void;
  onStageChange?: (stage: TrackingStage, viewAngle: string | null) => void;
  activeProductProfile?: Product | null;
  disabled?: boolean;
  enableContinuousTracking?: boolean;
  autoShowDeviceSelector?: boolean;
}) {
  const { user, isDemoSession } = useAuth();
  const healthQuery = useBackendHealth();
  const isAiBackendOnline = Boolean(healthQuery.data?.data && !healthQuery.isError);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackerRef = useRef<ProductTrackerState>(createInitialTrackerState());
  const loopTimerRef = useRef<number | null>(null);
  const isLoopActiveRef = useRef(false);
  const scanBeamRef = useRef<HTMLDivElement>(null);

  const [status, setStatus] = useState<CameraStatus>('idle');
  const [permissionState, setPermissionState] = useState<PermissionStateLabel>('prompt');
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [capturedFiles, setCapturedFiles] = useState<File[]>([]);

  // Store parent callbacks in refs so inline arrows in parent components NEVER
  // invalidate stopStream/unmount cleanup or tear down an active camera stream.
  const onStageChangeRef = useRef(onStageChange);
  const onLiveInspectionCreatedRef = useRef(onLiveInspectionCreated);
  const onInspectCapturesRef = useRef(onInspectCaptures);
  const onCaptureRef = useRef(onCapture);

  useEffect(() => {
    onStageChangeRef.current = onStageChange;
  }, [onStageChange]);

  useEffect(() => {
    onLiveInspectionCreatedRef.current = onLiveInspectionCreated;
  }, [onLiveInspectionCreated]);

  useEffect(() => {
    onInspectCapturesRef.current = onInspectCaptures;
  }, [onInspectCaptures]);

  useEffect(() => {
    onCaptureRef.current = onCapture;
  }, [onCapture]);

  // Real-time continuous inspection state
  const [autoInspectActive, setAutoInspectActive] = useState<boolean>(false);
  const [pipelineStage, setPipelineStage] = useState<TrackingStage>('idle');
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [detectedBBox, setDetectedBBox] = useState<BBox | null>(null);
  const [detectedViewAngle, setDetectedViewAngle] = useState<string | null>(null);
  const [queueStatus, setQueueStatus] = useState<string>('Idle');
  const [droppedCount, setDroppedCount] = useState<number>(0);
  const [liveCount, setLiveCount] = useState<number>(0);
  const [lastDropReason, setLastDropReason] = useState<string | null>(null);
  const [latestLiveResult, setLatestLiveResult] = useState<Inspection | null>(null);

  const updateStage = useCallback((next: TrackingStage, angle: string | null = null) => {
    setPipelineStage(next);
    onStageChangeRef.current?.(next, angle);
  }, []);

  const isScanningBeamActive =
    status === 'active' &&
    autoInspectActive &&
    (pipelineStage === 'product_detected' ||
      pipelineStage === 'tracking_product' ||
      pipelineStage === 'analysing_references' ||
      pipelineStage === 'detecting_defects' ||
      pipelineStage === 'calculating_score');

  useScanBeamAnimation(scanBeamRef, isScanningBeamActive);

  const previews = useMemo<CapturedPreview[]>(
    () =>
      capturedFiles.map((file, idx) => ({
        id: `${file.name}-${file.lastModified}-${idx}`,
        file,
        url: URL.createObjectURL(file),
      })),
    [capturedFiles],
  );

  useEffect(() => {
    return () => {
      for (const item of previews) {
        URL.revokeObjectURL(item.url);
      }
    };
  }, [previews]);

  const stopTrackingLoop = useCallback(() => {
    isLoopActiveRef.current = false;
    if (loopTimerRef.current !== null) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    setAutoInspectActive(false);
    setDetectedBBox(null);
    setActiveTrackId(null);
    setQueueStatus('Idle');
    updateStage('idle', null);
  }, [updateStage]);

  const stopStream = useCallback(() => {
    stopTrackingLoop();
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.onended = null;
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [stopTrackingLoop]);

  const refreshVideoDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all.filter((d) => d.kind === 'videoinput');
      setDevices(videoInputs);
      if (videoInputs.length > 0 && videoInputs[0].deviceId) {
        setSelectedDeviceId((prev) => prev || videoInputs[0].deviceId);
      }
    } catch {
      // Ignore browser enumeration restriction before permission
    }
  }, []);

  useEffect(() => {
    void refreshVideoDevices();
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.addEventListener) return;
    const handler = () => void refreshVideoDevices();
    mediaDevices.addEventListener('devicechange', handler);
    return () => {
      mediaDevices.removeEventListener('devicechange', handler);
    };
  }, [refreshVideoDevices]);

  useEffect(() => {
    let active = true;
    const permApi = navigator.permissions;
    if (!permApi?.query) {
      setPermissionState('unsupported');
      return;
    }
    permApi
      .query({ name: 'camera' as PermissionName })
      .then((res) => {
        if (!active) return;
        const mapState = (s: PermissionState): PermissionStateLabel =>
          s === 'granted' || s === 'denied' || s === 'prompt' ? s : 'prompt';
        setPermissionState(mapState(res.state));
        res.onchange = () => {
          if (active) setPermissionState(mapState(res.state));
        };
      })
      .catch(() => {
        if (active) setPermissionState('unsupported');
      });
    return () => {
      active = false;
    };
  }, []);

  // Clean up camera tracks strictly on component unmount (stopStream has [] deps)
  useEffect(() => {
    return () => {
      stopStream();
    };
  }, [stopStream]);

  // Bind MediaStream AFTER React renders active video element & ensure playback starts cleanly
  const attachStreamToVideo = useCallback((stream: MediaStream) => {
    const video = videoRef.current;
    if (!video) return;
    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }
    if (typeof video.play === 'function') {
      void Promise.resolve(video.play()).catch(() => {
        // Autoplay promise rejection guarded safely when muted or inside jsdom
      });
    }
  }, []);

  useEffect(() => {
    if (status === 'active' && streamRef.current) {
      attachStreamToVideo(streamRef.current);
    }
  }, [status, attachStreamToVideo]);

  const startCamera = async (overrideDeviceId?: string) => {
    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (typeof window !== 'undefined' && !window.isSecureContext && !isLocalhost) {
      setStatus('insecure');
      setErrorDetail(
        'Camera access requires a secure HTTPS origin (or localhost). Open INSPECTRA over HTTPS to use your camera.',
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unavailable');
      setErrorDetail(
        'This browser does not support camera access (navigator.mediaDevices.getUserMedia). Use Image Upload instead.',
      );
      return;
    }

    stopStream();
    setStatus('requesting');
    setErrorDetail(null);

    const targetId = overrideDeviceId ?? selectedDeviceId;
    const preferredConstraints: MediaTrackConstraints = targetId
      ? { deviceId: { exact: targetId }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { width: { ideal: 1280 }, height: { ideal: 720 } };

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: preferredConstraints,
          audio: false,
        });
      } catch (firstErr) {
        const errName = (firstErr as { name?: string })?.name ?? '';
        // Retry with generic constraints when deviceId/resolution constraint fails on workstation webcams
        if (errName === 'OverconstrainedError' || errName === 'ConstraintNotSatisfiedError') {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: targetId ? { deviceId: { ideal: targetId } } : true,
              audio: false,
            });
          } catch {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          }
        } else {
          throw firstErr;
        }
      }

      setPermissionState('granted');
      setStatus('starting');
      streamRef.current = stream;

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          stopTrackingLoop();
          setStatus('interrupted');
          setErrorDetail(
            'Camera stream was interrupted or disconnected. Click Restart Camera to resume.',
          );
        };
        const settings = videoTrack.getSettings?.();
        if (settings?.deviceId) {
          setSelectedDeviceId(settings.deviceId);
        }
      }

      attachStreamToVideo(stream);
      trackerRef.current = createInitialTrackerState();
      setStatus('active');
      if (enableContinuousTracking) {
        setAutoInspectActive(true);
        updateStage('waiting_for_product', null);
      } else {
        updateStage('idle', null);
      }
      await refreshVideoDevices();
    } catch (err) {
      const domErr = err as { name?: string; message?: string };
      const errName = domErr?.name ?? '';

      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setPermissionState('denied');
        setStatus('denied');
        setErrorDetail(
          'Camera permission was denied. Allow camera access in your browser site settings and click Retry Camera.',
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setStatus('not_found');
        setErrorDetail(
          'No camera device was found on this workstation. Connect a webcam or switch to Image Upload.',
        );
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        setStatus('in_use');
        setErrorDetail(
          'The selected camera is already in use by another application. Close the other app and click Retry Camera.',
        );
      } else {
        setStatus('denied');
        setErrorDetail(domErr?.message || 'Unable to access camera feed.');
      }
    }
  };

  // Real-time continuous frame acquisition, product tracking, reference matching & defect inspection
  useEffect(() => {
    if (!autoInspectActive || status !== 'active' || !enableContinuousTracking) {
      return;
    }

    if (!analysisCanvasRef.current) {
      analysisCanvasRef.current = document.createElement('canvas');
    }

    isLoopActiveRef.current = true;
    const scheduleNext = () => {
      if (!isLoopActiveRef.current) return;
      loopTimerRef.current = window.setTimeout(() => {
        void processTick();
      }, 750);
    };

    const processTick = async () => {
      if (!isLoopActiveRef.current || !videoRef.current || !analysisCanvasRef.current) {
        return;
      }

      const tracker = trackerRef.current;
      const metrics = analyzeVideoFrame(
        videoRef.current,
        analysisCanvasRef.current,
        tracker.backgroundSignature,
      );

      if (!metrics) {
        scheduleNext();
        return;
      }

      if (!metrics.isAcceptable) {
        tracker.droppedFrames += 1;
        setDroppedCount(tracker.droppedFrames);
        setLastDropReason(metrics.rejectionReason);
        scheduleNext();
        return;
      }

      setLastDropReason(null);

      // Learn idle scene background baseline if no product present yet
      if (!metrics.hasProduct) {
        if (!tracker.backgroundSignature) {
          tracker.backgroundSignature = metrics.signature;
        }
        setDetectedBBox(null);
        setDetectedViewAngle(null);
        setActiveTrackId(null);
        updateStage('waiting_for_product', null);
        scheduleNext();
        return;
      }

      const now = Date.now();
      const diffFromPrev = signatureDistance(metrics.signature, tracker.previousSignature);
      const diffFromLastInspected = signatureDistance(
        metrics.signature,
        tracker.lastInspectedSignature,
      );
      tracker.previousSignature = metrics.signature;

      setDetectedBBox(metrics.detectedBBox);
      setDetectedViewAngle(metrics.estimatedViewAngle);

      const isNewOrMovedProduct =
        tracker.lastInspectedSignature === null || diffFromLastInspected > 9.0;

      if (!isNewOrMovedProduct || now < tracker.cooldownUntilMs) {
        tracker.stableFramesCount = 0;
        tracker.bestFrameBlob = null;
        tracker.bestFrameSharpness = 0;
        setQueueStatus('Duplicate Suppressed');
        scheduleNext();
        return;
      }

      const trackNum = tracker.inspectedCount + 1;
      const trackId = `TRK-${String(trackNum).padStart(3, '0')}`;
      tracker.activeTrackId = trackId;
      setActiveTrackId(trackId);
      updateStage('product_detected', metrics.estimatedViewAngle);

      if (diffFromPrev < 8.5 || tracker.stableFramesCount === 0) {
        tracker.stableFramesCount += 1;
        updateStage('tracking_product', metrics.estimatedViewAngle);
        if (metrics.sharpnessScore >= tracker.bestFrameSharpness) {
          const candidateBlob = await captureHighResBlob(videoRef.current);
          if (candidateBlob) {
            tracker.bestFrameBlob = candidateBlob;
            tracker.bestFrameSharpness = metrics.sharpnessScore;
            tracker.bestFrameViewAngle = metrics.estimatedViewAngle;
          }
        }
      } else {
        tracker.stableFramesCount = 1;
        tracker.bestFrameSharpness = 0;
      }

      if (tracker.stableFramesCount >= 2 && tracker.bestFrameBlob) {
        updateStage('analysing_references', tracker.bestFrameViewAngle);
        setQueueStatus(`Matching Reference (${tracker.bestFrameViewAngle})`);

        const frameFile = new File([tracker.bestFrameBlob], `live-${trackId.toLowerCase()}.jpg`, {
          type: 'image/jpeg',
        });

        try {
          updateStage('detecting_defects', tracker.bestFrameViewAngle);
          setQueueStatus(`Inferencing ${trackId}`);

          const result = await runMultiImageInspectionPipeline({
            files: [frameFile],
            source: 'webcam',
            groupingMode: 'single_product',
            isDemoSession,
            userId: user?.user_id,
            productProfile: activeProductProfile,
            activeViewAngle: tracker.bestFrameViewAngle,
          });

          updateStage('calculating_score', tracker.bestFrameViewAngle);
          const created = result.inspections[0] ?? null;
          if (created) {
            tracker.inspectedCount += 1;
            tracker.lastInspectedSignature = metrics.signature;
            tracker.cooldownUntilMs = Date.now() + 2400;
            setLiveCount(tracker.inspectedCount);
            setLatestLiveResult(created);
            onLiveInspectionCreatedRef.current?.(created);
            updateStage(
              created.model_summary?.inference_status === 'backend_unavailable'
                ? 'backend_unavailable'
                : 'inspection_complete',
              tracker.bestFrameViewAngle,
            );
          }
        } finally {
          tracker.stableFramesCount = 0;
          tracker.bestFrameBlob = null;
          tracker.bestFrameSharpness = 0;
          setQueueStatus('Idle');
        }
      }

      scheduleNext();
    };

    updateStage('waiting_for_product', null);
    scheduleNext();

    return () => {
      isLoopActiveRef.current = false;
      if (loopTimerRef.current !== null) {
        window.clearTimeout(loopTimerRef.current);
        loopTimerRef.current = null;
      }
    };
  }, [
    autoInspectActive,
    status,
    enableContinuousTracking,
    isDemoSession,
    user?.user_id,
    activeProductProfile,
    updateStage,
  ]);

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

        if (onInspectCapturesRef.current) {
          setCapturedFiles((prev) => [...prev, capturedFile]);
        } else if (onCaptureRef.current) {
          onCaptureRef.current(capturedFile);
        }
      },
      'image/jpeg',
      0.92,
    );
  };

  const activeStepIdx = useMemo(() => {
    if (pipelineStage === 'inspection_complete' || pipelineStage === 'backend_unavailable') return 3;
    if (pipelineStage === 'detecting_defects' || pipelineStage === 'calculating_score') return 2;
    if (pipelineStage === 'analysing_references') return 1;
    if (pipelineStage === 'product_detected' || pipelineStage === 'tracking_product') return 0;
    return -1;
  }, [pipelineStage]);

  return (
    <div className="space-y-4">
      {/* Light Industrial Camera Telemetry Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-subtle bg-surface px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
              status === 'active'
                ? 'bg-secondary-container text-primary'
                : status === 'idle' || status === 'requesting' || status === 'starting'
                  ? 'bg-surface-container text-secondary'
                  : 'bg-error-container text-error'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                status === 'active'
                  ? 'bg-primary'
                  : status === 'idle' || status === 'requesting' || status === 'starting'
                    ? 'bg-outline'
                    : 'bg-error'
              }`}
              aria-hidden="true"
            />
            {status === 'active'
              ? autoInspectActive
                ? STAGE_LABELS[pipelineStage]
                : 'Camera Ready'
              : status === 'requesting'
                ? 'Requesting Permission'
                : status === 'starting'
                  ? 'Connecting'
                  : status === 'idle'
                    ? 'Camera Disconnected'
                    : 'Camera Error'}
          </span>

          <span className="font-mono text-[11px] text-secondary">
            Permission:{' '}
            <span className="font-semibold text-inverse-surface">{permissionState}</span> ·
            Prototype Mode
          </span>
        </div>

        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-secondary">
          <Cpu className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {isDemoSession
            ? 'Inference: Demo Mode (Simulated)'
            : isAiBackendOnline
              ? 'Inference: AI Backend Ready'
              : 'Inference: Backend Offline'}
        </span>
      </div>

      {/* Camera Device Selector */}
      {(autoShowDeviceSelector && devices.length > 0) || devices.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="webcam-device-select" className="text-xs font-semibold text-secondary">
            Camera Device:
          </label>
          <select
            id="webcam-device-select"
            value={selectedDeviceId}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedDeviceId(nextId);
              if (status === 'active') {
                void startCamera(nextId);
              }
            }}
            className="h-9 rounded-xl border border-outline/25 bg-surface-card px-3 text-xs font-medium text-inverse-surface focus:border-primary focus:outline-none"
          >
            {devices.map((dev, idx) => (
              <option key={dev.deviceId || idx} value={dev.deviceId}>
                {dev.label || `Camera ${idx + 1}`}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {/* Always-mounted Video Stream Viewport (never display:none so srcObject surface allocates reliably) */}
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-outline-subtle bg-surface-container">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          onLoadedMetadata={() => {
            if (videoRef.current && typeof videoRef.current.play === 'function') {
              void Promise.resolve(videoRef.current.play()).catch(() => {});
            }
          }}
          className={`h-full w-full object-contain transition-opacity duration-150 ${
            status === 'active' ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        />

        {status === 'active' ? (
          <>
            {/* Optical Scan Beam — visible & animated ONLY when camera is active and scanning a product */}
            {isScanningBeamActive ? (
              <div
                ref={scanBeamRef}
                className="pointer-events-none absolute inset-x-[12%] top-[12%] h-0.5 rounded-full bg-primary shadow-[0_0_8px_rgba(0,73,38,0.45)]"
                aria-hidden="true"
              />
            ) : null}

            {/* Real Detected Foreground Product Box */}
            {detectedBBox ? (
              <div
                style={{
                  left: `${detectedBBox.x * 100}%`,
                  top: `${detectedBBox.y * 100}%`,
                  width: `${detectedBBox.width * 100}%`,
                  height: `${detectedBBox.height * 100}%`,
                }}
                className="pointer-events-none absolute rounded-lg border-2 border-primary bg-primary/5 transition-all duration-150"
              >
                <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-primary px-2 py-0.5 font-mono text-[10px] font-bold text-white shadow">
                  {activeTrackId ?? 'TRACKED'} · {detectedViewAngle ?? 'Front View'}
                </span>
              </div>
            ) : null}

            {/* Localized Defects from Latest Completed Tracked Unit */}
            {autoInspectActive &&
            pipelineStage === 'inspection_complete' &&
            latestLiveResult &&
            latestLiveResult.defects.length > 0
              ? latestLiveResult.defects.map((defect, idx) => {
                  if (!defect.bbox) return null;
                  return (
                    <div
                      key={defect.defect_id}
                      style={{
                        left: `${defect.bbox.x * 100}%`,
                        top: `${defect.bbox.y * 100}%`,
                        width: `${defect.bbox.width * 100}%`,
                        height: `${defect.bbox.height * 100}%`,
                      }}
                      className={`pointer-events-none absolute border-2 ${
                        defect.source === 'anomaly_model'
                          ? 'border-dashed border-warning bg-warning/15'
                          : 'border-error bg-error/15'
                      }`}
                    >
                      <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-error px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow">
                        #{idx + 1} {defect.defect_type}
                        {defect.confidence !== null
                          ? ` (${Math.round(defect.confidence * 100)}%)`
                          : ''}
                      </span>
                    </div>
                  );
                })
              : null}

            {/* Bottom Live Stream Status Bar (Light Card Surface) */}
            <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-outline/20 bg-surface-card/95 px-3 py-1.5 font-mono text-[11px] text-inverse-surface shadow-card backdrop-blur">
              <span className="font-semibold text-primary">
                {autoInspectActive ? STAGE_LABELS[pipelineStage] : 'Live Feed Active · Paused'}
              </span>
              <span className="text-secondary">
                Queue: {queueStatus} · Inspected: {liveCount} · Dropped: {droppedCount}
              </span>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex h-full flex-col items-center justify-center px-6 text-center">
            {status === 'idle' || status === 'requesting' || status === 'starting' ? (
              <Camera className="h-9 w-9 text-primary" aria-hidden="true" />
            ) : (
              <VideoOff className="h-9 w-9 text-error" aria-hidden="true" />
            )}
            <p className="mt-2.5 text-sm font-semibold text-inverse-surface">
              {status === 'idle'
                ? 'Camera Disconnected'
                : status === 'requesting'
                  ? 'Requesting Permission...'
                  : status === 'starting'
                    ? 'Connecting Camera...'
                    : 'Camera Error'}
            </p>
            <p className="mt-1 max-w-md text-xs text-secondary">
              {errorDetail ??
                'Click "Start Camera" to grant webcam permission and continuously inspect products appearing in the camera field of view.'}
            </p>
            {errorDetail ? (
              <div
                role="alert"
                className="mt-3 inline-flex items-center gap-1.5 rounded-pill border border-error/25 bg-error-container/70 px-3 py-1 text-[11px] font-medium text-error"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Real camera feed required — no simulated feed substituted</span>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Real Pipeline-Driven Scanning Progress Bar (shown while camera active) */}
      {status === 'active' && autoInspectActive ? (
        <div className="rounded-xl border border-outline-subtle bg-surface p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-inverse-surface">
              Pipeline State:{' '}
              <span className="font-mono text-primary">{STAGE_LABELS[pipelineStage]}</span>
            </span>
            {activeTrackId ? (
              <span className="font-mono text-[11px] text-secondary">
                Track {activeTrackId}
                {detectedViewAngle ? ` · View: ${detectedViewAngle}` : ''}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {STAGE_PROGRESS_STEPS.map((step, idx) => {
              const reached = activeStepIdx >= idx;
              const current = activeStepIdx === idx;
              return (
                <div
                  key={step.key}
                  className={`rounded-lg border px-2.5 py-1.5 text-center font-mono text-[10px] font-semibold transition-colors ${
                    current
                      ? 'border-primary bg-primary text-white'
                      : reached
                        ? 'border-primary/25 bg-secondary-container text-primary'
                        : 'border-outline-subtle bg-surface-card text-secondary'
                  }`}
                >
                  {step.label}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Camera & Scanning Controls */}
      <div className="flex flex-wrap items-center gap-2.5">
        {status !== 'active' ? (
          <Button
            variant="primary"
            size="sm"
            onClick={() => void startCamera()}
            disabled={status === 'starting' || status === 'requesting'}
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {status === 'requesting'
                ? 'Requesting Permission...'
                : status === 'starting'
                  ? 'Connecting...'
                  : errorDetail
                    ? 'Retry Camera'
                    : 'Start Camera'}
            </span>
          </Button>
        ) : (
          <>
            {enableContinuousTracking ? (
              <Button
                variant={autoInspectActive ? 'secondary' : 'primary'}
                size="sm"
                onClick={() => {
                  const next = !autoInspectActive;
                  setAutoInspectActive(next);
                  if (!next) {
                    updateStage('idle', null);
                  } else {
                    updateStage('waiting_for_product', null);
                  }
                }}
                disabled={disabled}
              >
                {autoInspectActive ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pause Continuous Scan</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Resume Continuous Scan</span>
                  </>
                )}
              </Button>
            ) : null}

            <Button variant="secondary" size="sm" onClick={captureSnapshot} disabled={disabled}>
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Capture Frame</span>
            </Button>

            <Button variant="secondary" size="sm" onClick={() => void startCamera()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Restart Camera</span>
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

      {/* Honest AI Backend Unavailable Notice during Live Scanning */}
      {status === 'active' && autoInspectActive && !isDemoSession && !isAiBackendOnline ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning-container/60 px-3.5 py-2.5 text-xs text-warning"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>AI Inference Backend Offline:</strong> Live camera stream and foreground product
            tracking are active, saving local pre-check units without fabricated defect predictions.
            Start the FastAPI CV engine on port 8000 for automated defect inference.
          </span>
        </div>
      ) : null}

      {lastDropReason ? (
        <p className="text-[11px] text-secondary">
          Quality filter: <span className="font-mono text-warning">{lastDropReason}</span>
        </p>
      ) : null}

      {/* Latest Live Tracked Product Result */}
      {latestLiveResult ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-surface p-3.5 text-xs">
          <div className="flex items-center gap-2.5">
            {latestLiveResult.decision === 'PASS' ? (
              <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
            ) : (
              <Activity className="h-4 w-4 text-warning" aria-hidden="true" />
            )}
            <div>
              <p className="font-semibold text-inverse-surface">
                Latest Tracked Product ·{' '}
                <span className="font-mono">
                  {latestLiveResult.serial_number ??
                    latestLiveResult.product_code ??
                    latestLiveResult.inspection_id.slice(0, 8)}
                </span>
              </p>
              <p className="text-[11px] text-secondary">
                {latestLiveResult.defects.length} defect(s) · View:{' '}
                {latestLiveResult.matched_reference_view ?? 'Front View'} · Score:{' '}
                {latestLiveResult.quality_score !== null &&
                latestLiveResult.quality_score !== undefined
                  ? `${latestLiveResult.quality_score} / 100`
                  : 'N/A'}
              </p>
            </div>
          </div>
          <DecisionBadge decision={latestLiveResult.decision} />
        </div>
      ) : null}

      {/* Manual Multi-Capture Preview Gallery */}
      {onInspectCaptures && capturedFiles.length > 0 ? (
        <div className="space-y-3 rounded-xl border border-outline-subtle bg-surface p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-pill bg-secondary-container px-2.5 py-0.5 font-mono text-xs font-semibold text-primary">
              {capturedFiles.length} Captured {capturedFiles.length === 1 ? 'Frame' : 'Frames'}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => setCapturedFiles([])}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Captures</span>
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={disabled}
                onClick={() => onInspectCaptures(capturedFiles)}
              >
                <span>
                  {disabled
                    ? 'Inspecting...'
                    : `Inspect ${capturedFiles.length} Captured ${capturedFiles.length === 1 ? 'Image' : 'Images'}`}
                </span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {previews.map((item, idx) => (
              <div
                key={item.id}
                className="relative overflow-hidden rounded-xl border border-outline-subtle bg-surface-card p-1.5"
              >
                <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-surface-container">
                  <img
                    src={item.url}
                    alt={`Captured frame ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute left-1.5 top-1.5 rounded bg-inverse-surface/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    #{idx + 1}
                  </span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      setCapturedFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label={`Remove captured frame ${idx + 1}`}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-surface-card/90 text-inverse-surface shadow-card hover:bg-error hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
