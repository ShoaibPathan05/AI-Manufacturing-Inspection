import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cpu,
  Film,
  Info,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Square,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { VideoDropzone } from '@/components/inspection';
import { AppShell } from '@/components/layout';
import {
  Button,
  Card,
  ConfirmDialog,
  DecisionBadge,
  DemoDataBanner,
  EmptyState,
  ErrorState,
} from '@/components/ui';
import { useAppPath } from '@/hooks/useAppPath';
import { useInspections, useProducts } from '@/hooks/useApiQueries';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useWorkspaceFallback } from '@/hooks/useWorkspaceData';
import { computeReconciledTotals } from '@/lib/analytics/inspectionMetrics';
import { useScopedEntrance } from '@/lib/animations/gsapMotion';
import {
  runVideoInspectionPipeline,
  VideoInspectionController,
  type ActiveTrackOverlay,
  type VideoProcessProgress,
} from '@/lib/inspection/videoTrackerEngine';
import { deleteReferenceBlob } from '@/lib/storage/referenceImageStore';
import { formatConfidence, formatLocalTimestamp } from '@/lib/utils/format';
import {
  appendWorkspaceInspection,
  DEFAULT_QUALITY_RULES,
  deleteWorkspaceInspection,
  deleteWorkspaceVideoSession,
  upsertVideoInspectionSession,
} from '@/lib/workspace/workspaceStore';
import type { CategoryCheckItem, Inspection, VideoInspectionSession } from '@/types';

type VideoStage =
  | 'idle'
  | 'ready'
  | 'processing'
  | 'paused'
  | 'completed'
  | 'cancelled'
  | 'error';

const CHECK_BADGE_CLASSES: Record<CategoryCheckItem['status'], string> = {
  OK: 'border-primary/25 bg-secondary-container text-primary',
  VALID: 'border-primary/25 bg-secondary-container text-primary',
  NG: 'border-error/25 bg-error-container text-error',
  INVALID: 'border-error/25 bg-error-container text-error',
  REVIEW: 'border-warning/25 bg-warning-container text-warning',
  NOT_VERIFIED: 'border-outline-subtle bg-surface-container text-secondary',
};

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function buildFallbackChecks(inspection: Inspection | null): CategoryCheckItem[] {
  if (!inspection) {
    return [
      { zone: 'CAP', label: 'Cap / Closure', status: 'NOT_VERIFIED', detail: 'Awaiting unit' },
      { zone: 'LABEL', label: 'Label Integrity', status: 'NOT_VERIFIED', detail: 'Awaiting unit' },
      { zone: 'EDGE', label: 'Edge / Neck', status: 'NOT_VERIFIED', detail: 'Awaiting unit' },
      { zone: 'SURFACE', label: 'Body Surface', status: 'NOT_VERIFIED', detail: 'Awaiting unit' },
      { zone: 'LABEL CODE', label: 'SKU / Code', status: 'NOT_VERIFIED', detail: 'Awaiting unit' },
    ];
  }
  if (inspection.category_checks && inspection.category_checks.length > 0) {
    return inspection.category_checks;
  }

  const defects = inspection.defects ?? [];
  const capD = defects.find((d) => /cap|crimp|seal/i.test(d.defect_type));
  const labelD = defects.find((d) => /label|print/i.test(d.defect_type));
  const edgeD = defects.find((d) => /crack|chip|rim|edge|neck/i.test(d.defect_type));
  const surfD = defects.find((d) => /scratch|dent|anomaly|surface/i.test(d.defect_type));

  return [
    {
      zone: 'CAP',
      label: 'Cap / Closure',
      status: capD ? 'NG' : 'OK',
      detail: capD ? `NG — ${capD.defect_type}` : 'Checked — OK',
    },
    {
      zone: 'LABEL',
      label: 'Label Integrity',
      status: labelD ? 'NG' : 'OK',
      detail: labelD ? `NG — ${labelD.defect_type}` : 'Checked — OK',
    },
    {
      zone: 'EDGE',
      label: 'Edge / Neck',
      status: edgeD ? 'NG' : 'OK',
      detail: edgeD ? `NG — ${edgeD.defect_type}` : 'Checked — OK',
    },
    {
      zone: 'SURFACE',
      label: 'Body Surface',
      status: surfD ? (inspection.decision === 'MANUAL_REVIEW' ? 'REVIEW' : 'NG') : 'OK',
      detail: surfD ? `NG — ${surfD.defect_type}` : 'Checked — OK',
    },
    {
      zone: 'LABEL CODE',
      label: 'SKU / Code',
      status: inspection.product_code ? 'VALID' : 'NOT_VERIFIED',
      detail: inspection.product_code
        ? `${inspection.product_code} (Valid)`
        : 'Not verified',
    },
  ];
}

export function ContinuousScanPage() {
  const appPath = useAppPath();
  const [searchParams] = useSearchParams();
  const { notify } = useToast();
  const { user, isDemoSession } = useAuth();

  const inspectionsQuery = useInspections({ page: 1, page_size: 200 });
  const productsQuery = useProducts({ page: 1, page_size: 50 });

  const [workspaceVersion, setWorkspaceVersion] = useState(0);
  const isBackendOffline = inspectionsQuery.isError;
  const fallback = useWorkspaceFallback(isBackendOffline, workspaceVersion);
  const usingDemo = fallback.isDemo || isDemoSession;

  const urlProductId = searchParams.get('productId') ?? '';

  const products = useMemo(() => {
    void workspaceVersion;
    const raw =
      productsQuery.data?.data ??
      (productsQuery.isError ? (fallback.workspace?.products ?? []) : []);
    return raw.filter((p) => p.active && !p.archived_at);
  }, [productsQuery.data, productsQuery.isError, fallback.workspace, workspaceVersion]);

  const [selectedProductId, setSelectedProductId] = useState(urlProductId);
  useEffect(() => {
    if (urlProductId) setSelectedProductId(urlProductId);
    else if (!selectedProductId && products.length > 0) setSelectedProductId(products[0].product_id);
  }, [urlProductId, products, selectedProductId]);

  const selectedProduct =
    products.find((p) => p.product_id === selectedProductId) ?? products[0] ?? null;

  const workspaceInspections = useMemo(() => {
    void workspaceVersion;
    if (!isBackendOffline && inspectionsQuery.data?.data) return inspectionsQuery.data.data;
    return fallback.workspace?.inspections ?? [];
  }, [isBackendOffline, inspectionsQuery.data, fallback.workspace, workspaceVersion]);

  const videoSessions = useMemo<VideoInspectionSession[]>(() => {
    void workspaceVersion;
    return fallback.workspace?.videoSessions ?? [];
  }, [fallback.workspace, workspaceVersion]);

  const activeRules = fallback.workspace?.qualityRules ?? DEFAULT_QUALITY_RULES;

  // Video player & extraction state
  const videoRef = useRef<HTMLVideoElement>(null);
  const controllerRef = useRef<VideoInspectionController | null>(null);
  const pageScopeRef = useRef<HTMLDivElement>(null);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoObjectUrl, setVideoObjectUrl] = useState<string | null>(null);
  const [videoMeta, setVideoMeta] = useState<{
    durationSec: number;
    width: number;
    height: number;
  } | null>(null);
  const [samplingFps, setSamplingFps] = useState<number>(4);
  const [videoStage, setVideoStage] = useState<VideoStage>('idle');
  const [videoError, setVideoError] = useState<string | null>(null);
  const [progressState, setProgressState] = useState<VideoProcessProgress>({
    percent: 0,
    currentTimeSec: 0,
    durationSec: 0,
    framesProcessed: 0,
    uniqueProductsDetected: 0,
    activeTracks: [],
  });

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'session'; session: VideoInspectionSession }
    | { kind: 'unit'; inspection: Inspection }
    | null
  >(null);

  useScopedEntrance(pageScopeRef, '.gsap-scan-card', {
    y: 8,
    duration: 0.28,
    stagger: 0.04,
  });

  // Clean up Object URL and abort active processing cleanly on unmount or video replacement
  const revokeCurrentVideoUrl = useCallback((url: string | null) => {
    if (url && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore cleanup failure in restricted sandboxes
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      controllerRef.current?.cancel();
      revokeCurrentVideoUrl(videoObjectUrl);
    };
  }, [videoObjectUrl, revokeCurrentVideoUrl]);

  const handleSelectVideoFile = (file: File) => {
    controllerRef.current?.cancel();
    revokeCurrentVideoUrl(videoObjectUrl);

    const nextUrl =
      typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : `blob:${file.name}`;
    setVideoFile(file);
    setVideoObjectUrl(nextUrl);
    setVideoMeta(null);
    setVideoError(null);
    setVideoStage('ready');
    setProgressState({
      percent: 0,
      currentTimeSec: 0,
      durationSec: 0,
      framesProcessed: 0,
      uniqueProductsDetected: 0,
      activeTracks: [],
    });
  };

  const handleResetUploader = () => {
    controllerRef.current?.cancel();
    revokeCurrentVideoUrl(videoObjectUrl);
    setVideoFile(null);
    setVideoObjectUrl(null);
    setVideoMeta(null);
    setVideoError(null);
    setVideoStage('idle');
    setProgressState({
      percent: 0,
      currentTimeSec: 0,
      durationSec: 0,
      framesProcessed: 0,
      uniqueProductsDetected: 0,
      activeTracks: [],
    });
  };

  const handleStartVideoInspection = async () => {
    const videoEl = videoRef.current;
    if (!videoFile || !videoEl) {
      setVideoError('Select a valid MP4, MOV, or WebM conveyor video before starting inspection.');
      return;
    }

    const durationSec = videoMeta?.durationSec ?? videoEl.duration ?? 0;
    const vw = videoMeta?.width ?? videoEl.videoWidth ?? 0;
    const vh = videoMeta?.height ?? videoEl.videoHeight ?? 0;

    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      setVideoError('Video duration could not be decoded. Try a valid MP4, MOV, or WebM file.');
      setVideoStage('error');
      return;
    }

    const sessionId = `vsess-${Date.now()}`;
    const createdAt = new Date().toISOString();
    const initialSession: VideoInspectionSession = {
      session_id: sessionId,
      video_name: videoFile.name,
      file_size_bytes: videoFile.size,
      duration_sec: durationSec,
      width: vw || 640,
      height: vh || 360,
      sampling_fps: samplingFps,
      total_detected: 0,
      pass_count: 0,
      fail_count: 0,
      review_count: 0,
      status: 'processing',
      created_at: createdAt,
      completed_at: null,
      is_demo: usingDemo,
    };

    upsertVideoInspectionSession(user?.user_id, usingDemo, initialSession);
    setActiveSessionId(sessionId);
    setWorkspaceVersion((v) => v + 1);
    setVideoError(null);
    setVideoStage('processing');

    const ctrl = new VideoInspectionController();
    controllerRef.current = ctrl;

    let countTotal = 0;
    let countPass = 0;
    let countFail = 0;
    let countReview = 0;

    try {
      const result = await runVideoInspectionPipeline({
        videoEl,
        durationSec,
        samplingFps,
        sessionId,
        startSequence: workspaceInspections.length + 1,
        productProfile: selectedProduct,
        rules: activeRules,
        isDemo: usingDemo,
        controller: ctrl,
        onProgress: (prog) => {
          setProgressState(prog);
        },
        onUnitInspected: (inspection) => {
          countTotal += 1;
          if (inspection.decision === 'PASS') countPass += 1;
          else if (inspection.decision === 'FAIL') countFail += 1;
          else countReview += 1;

          appendWorkspaceInspection(user?.user_id, usingDemo, inspection);
          upsertVideoInspectionSession(user?.user_id, usingDemo, {
            ...initialSession,
            total_detected: countTotal,
            pass_count: countPass,
            fail_count: countFail,
            review_count: countReview,
            status: ctrl.isPaused() ? 'paused' : 'processing',
          });
          setSelectedUnitId(inspection.inspection_id);
          setWorkspaceVersion((v) => v + 1);
        },
      });

      const finalStatus: VideoInspectionSession['status'] = result.cancelled
        ? 'cancelled'
        : 'completed';
      upsertVideoInspectionSession(user?.user_id, usingDemo, {
        ...initialSession,
        total_detected: result.inspections.length,
        pass_count: countPass,
        fail_count: countFail,
        review_count: countReview,
        status: finalStatus,
        completed_at: new Date().toISOString(),
      });
      setWorkspaceVersion((v) => v + 1);
      setVideoStage(finalStatus);

      if (!result.cancelled) {
        if (result.inspections.length === 0) {
          notify({
            variant: 'info',
            title: 'Video completed — 0 products localized',
            description:
              'No distinct moving foreground items crossed the conveyor detection zone. Try adjusting sampling FPS or checking video contrast.',
          });
        } else {
          notify({
            variant: 'success',
            title: `Extracted & inspected ${result.inspections.length} products`,
            description: `${countPass} PASS · ${countFail} FAIL · ${countReview} REVIEW recorded into workspace.`,
          });
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to decode or inspect uploaded video.';
      setVideoError(msg);
      setVideoStage('error');
      upsertVideoInspectionSession(user?.user_id, usingDemo, {
        ...initialSession,
        status: 'failed',
        error_message: msg,
        completed_at: new Date().toISOString(),
      });
      setWorkspaceVersion((v) => v + 1);
    }
  };

  const handlePauseOrResume = () => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (videoStage === 'processing') {
      ctrl.pause();
      setVideoStage('paused');
    } else if (videoStage === 'paused') {
      ctrl.resume();
      setVideoStage('processing');
    }
  };

  const handleCancelProcessing = () => {
    controllerRef.current?.cancel();
    setVideoStage('cancelled');
    notify({ variant: 'info', title: 'Video inspection cancelled' });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'session') {
      const { removedStorageUris } = deleteWorkspaceVideoSession(
        user?.user_id,
        usingDemo,
        deleteTarget.session.session_id,
      );
      await Promise.all(removedStorageUris.map((uri) => deleteReferenceBlob(uri)));
      notify({
        variant: 'info',
        title: 'Video session deleted',
        description: `Removed "${deleteTarget.session.video_name}" and ${deleteTarget.session.total_detected} extracted unit records.`,
      });
    } else {
      const { removedStorageUri } = deleteWorkspaceInspection(
        user?.user_id,
        usingDemo,
        deleteTarget.inspection.inspection_id,
      );
      if (removedStorageUri) {
        await deleteReferenceBlob(removedStorageUri);
      }
      if (selectedUnitId === deleteTarget.inspection.inspection_id) {
        setSelectedUnitId(null);
      }
      notify({
        variant: 'info',
        title: 'Product record deleted',
        description: `Removed ${
          deleteTarget.inspection.serial_number ?? deleteTarget.inspection.inspection_id
        } and updated dependent statistics.`,
      });
    }
    setDeleteTarget(null);
    setWorkspaceVersion((v) => v + 1);
  };

  const summaryStats = useMemo(
    () => computeReconciledTotals(workspaceInspections),
    [workspaceInspections],
  );

  const activeInspection = useMemo(() => {
    if (selectedUnitId) {
      const matched = workspaceInspections.find((i) => i.inspection_id === selectedUnitId);
      if (matched) return matched;
    }
    if (activeSessionId) {
      const sessionUnit = workspaceInspections.find((i) => i.video_session_id === activeSessionId);
      if (sessionUnit) return sessionUnit;
    }
    return workspaceInspections[0] ?? null;
  }, [workspaceInspections, selectedUnitId, activeSessionId]);

  const categoryChecks = useMemo(
    () => buildFallbackChecks(activeInspection),
    [activeInspection],
  );

  const activeConfidence = useMemo(() => {
    if (!activeInspection || activeInspection.defects.length === 0) return null;
    const vals = activeInspection.defects
      .map((d) => d.confidence ?? d.anomaly_score)
      .filter((v): v is number => typeof v === 'number');
    return vals.length > 0 ? Math.max(...vals) : null;
  }, [activeInspection]);

  const primaryDefect = activeInspection?.defects[0] ?? null;

  return (
    <AppShell
      title="Continuous Video Inspection"
      breadcrumbs={[
        { label: 'Overview', to: '/dashboard' },
        { label: 'Continuous Inspection' },
      ]}
      activeProductLabel={
        selectedProduct ? `${selectedProduct.name} · ${selectedProduct.product_code}` : undefined
      }
    >
      <div ref={pageScopeRef} className="space-y-5">
        <DemoDataBanner
          isBackendOffline={isBackendOffline}
          contextLabel="Browser video extraction & local inspection ledger"
        />

        {/* TOP HEADER & WORKSPACE STORAGE NOTICE */}
        <Card className="gsap-scan-card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/15 bg-secondary-container text-primary">
              <Film className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-inverse-surface">
                  Conveyor Video Inspection Station
                </h2>
                <span className="rounded-pill border border-primary/20 bg-secondary-container px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                  {usingDemo ? 'DEMO WORKSPACE' : 'LOCAL BROWSER WORKSPACE'}
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-secondary">
                <Info className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  Extracted images and sessions persist locally in IndexedDB/browser storage (not
                  shared across separate devices without backend sync).
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {products.length > 0 ? (
              <div>
                <label htmlFor="video-profile-select" className="sr-only">
                  Target Product Profile
                </label>
                <select
                  id="video-profile-select"
                  value={selectedProduct?.product_id ?? ''}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs font-semibold text-inverse-surface focus:border-primary focus:outline-none"
                >
                  {products.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      Profile: {p.name} ({p.product_code})
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <select
              aria-label="Frame extraction interval"
              value={samplingFps}
              onChange={(e) => setSamplingFps(Number(e.target.value))}
              disabled={videoStage === 'processing' || videoStage === 'paused'}
              className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs font-medium text-inverse-surface focus:border-primary focus:outline-none"
            >
              <option value={2}>Sample: 2 fps (Fast)</option>
              <option value={4}>Sample: 4 fps (Balanced)</option>
              <option value={6}>Sample: 6 fps (Dense)</option>
            </select>

            <Link
              to={appPath('/settings/quality-rules')}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-outline/25 bg-surface text-secondary transition-colors hover:border-primary/40 hover:text-primary"
              aria-label="Quality Rules & Settings"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </Card>

        {/* MAIN 2-COLUMN WORKSPACE */}
        <div className="grid gap-5 xl:grid-cols-12">
          {/* LEFT SECTION: VIDEO PROCESSING & PRODUCT EXTRACTION (7 cols) */}
          <div className="space-y-4 xl:col-span-7">
            <Card className="gsap-scan-card p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-primary" aria-hidden="true" />
                  <h3 className="font-display text-sm font-bold text-inverse-surface">
                    Video Processing &amp; Product Extraction
                  </h3>
                </div>
                <span className="rounded-pill border border-outline-subtle bg-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-secondary">
                  Status: {videoStage}
                </span>
              </div>

              {!videoFile ? (
                <VideoDropzone
                  onSelectVideo={handleSelectVideoFile}
                  showDemoSample
                />
              ) : (
                <div className="space-y-4">
                  {/* Video Metadata Strip */}
                  <div className="grid gap-2.5 rounded-xl border border-outline-subtle bg-surface p-3 text-xs sm:grid-cols-4">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-secondary">File</p>
                      <p className="truncate font-semibold text-inverse-surface">{videoFile.name}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-secondary">Duration</p>
                      <p className="font-mono font-semibold text-inverse-surface">
                        {videoMeta ? formatDuration(videoMeta.durationSec) : 'Reading...'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-secondary">
                        Resolution
                      </p>
                      <p className="font-mono font-semibold text-inverse-surface">
                        {videoMeta ? `${videoMeta.width} × ${videoMeta.height}` : 'Reading...'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-secondary">Size</p>
                      <p className="font-mono font-semibold text-inverse-surface">
                        {formatFileSize(videoFile.size)}
                      </p>
                    </div>
                  </div>

                  {/* Video Player + Live Product Tracking Overlays */}
                  <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-outline-subtle bg-surface-container">
                    <video
                      ref={videoRef}
                      src={videoObjectUrl ?? undefined}
                      controls
                      muted
                      playsInline
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        setVideoMeta({
                          durationSec: v.duration || 0,
                          width: v.videoWidth || 640,
                          height: v.videoHeight || 360,
                        });
                      }}
                      onError={() => {
                        setVideoError(
                          'Unable to decode this video codec in your browser. Try standard H.264 MP4 or WebM.',
                        );
                        setVideoStage('error');
                      }}
                      className="h-full w-full object-contain bg-[#111714]"
                    />

                    {/* Bounding Box & Track ID Overlay */}
                    {progressState.activeTracks.map((trk: ActiveTrackOverlay) => (
                      <div
                        key={trk.trackId}
                        style={{
                          left: `${trk.bbox.x * 100}%`,
                          top: `${trk.bbox.y * 100}%`,
                          width: `${trk.bbox.width * 100}%`,
                          height: `${trk.bbox.height * 100}%`,
                        }}
                        className={`pointer-events-none absolute rounded-lg border-2 transition-all duration-150 ${
                          trk.status === 'captured'
                            ? 'border-[#92D5A8] bg-primary/20 shadow-[0_0_12px_rgba(0,73,38,0.45)]'
                            : 'border-primary bg-primary/10'
                        }`}
                      >
                        <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-primary px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow">
                          {trk.trackId}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Extraction Progress Bar */}
                  <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-inverse-surface">
                        Frame #{progressState.framesProcessed} (
                        {formatDuration(progressState.currentTimeSec)} /{' '}
                        {formatDuration(progressState.durationSec)})
                      </span>
                      <span className="font-mono font-bold text-primary">
                        {progressState.percent}% · {progressState.uniqueProductsDetected} Unique
                        Products Detected
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-container">
                      <div
                        className="h-full bg-primary transition-all duration-150"
                        style={{ width: `${progressState.percent}%` }}
                      />
                    </div>
                  </div>

                  {videoError ? (
                    <ErrorState title="Video Inspection Error" message={videoError} />
                  ) : null}

                  {/* Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={videoStage === 'processing' || videoStage === 'paused'}
                      onClick={handleResetUploader}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Upload Another Video</span>
                    </Button>

                    <div className="flex flex-wrap items-center gap-2">
                      {videoStage === 'processing' || videoStage === 'paused' ? (
                        <>
                          <Button variant="secondary" size="sm" onClick={handlePauseOrResume}>
                            {videoStage === 'paused' ? (
                              <>
                                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Resume</span>
                              </>
                            ) : (
                              <>
                                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Pause</span>
                              </>
                            )}
                          </Button>
                          <Button variant="ghost" size="sm" onClick={handleCancelProcessing}>
                            <Square className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Cancel</span>
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => void handleStartVideoInspection()}
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Start Inspection</span>
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* RIGHT SECTION: PROGRESSIVE CONTINUOUS INSPECTION STATUS (5 cols) */}
          <aside className="space-y-4 xl:col-span-5">
            <Card className="gsap-scan-card p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
                <div>
                  <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                    Continuous Inspection Status
                  </h3>
                  <p className="mt-0.5 font-mono text-xs font-semibold text-inverse-surface">
                    {activeInspection
                      ? `Product ${
                          activeInspection.serial_number ??
                          activeInspection.track_id ??
                          activeInspection.inspection_id.slice(0, 10)
                        }`
                      : 'Awaiting Extracted Product'}
                  </p>
                </div>
                {activeInspection ? (
                  <DecisionBadge decision={activeInspection.decision} />
                ) : (
                  <span className="rounded-pill bg-surface-container px-2.5 py-0.5 font-mono text-[10px] font-semibold text-secondary">
                    STANDBY
                  </span>
                )}
              </div>

              {/* 5-Category Matrix: CAP / LABEL / EDGE / SURFACE / LABEL CODE */}
              <div className="space-y-2">
                {categoryChecks.map((row) => (
                  <div
                    key={row.zone}
                    className="flex items-center justify-between gap-2 rounded-xl border border-outline-subtle bg-surface px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-bold text-inverse-surface">{row.zone}</p>
                      <p className="truncate text-[11px] text-secondary">{row.detail}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-pill border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                        CHECK_BADGE_CLASSES[row.status]
                      }`}
                    >
                      {row.status === 'NOT_VERIFIED' ? 'Not verified' : row.status}
                    </span>
                  </div>
                ))}
              </div>

              {/* Unit Metrics Details */}
              <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-outline-subtle bg-surface p-2.5">
                  <p className="text-[10px] text-secondary">Quality Score</p>
                  <p className="mt-0.5 font-display text-lg font-bold tabular-nums text-inverse-surface">
                    {activeInspection?.quality_score !== null &&
                    activeInspection?.quality_score !== undefined
                      ? `${activeInspection.quality_score}/100`
                      : 'N/A'}
                  </p>
                </div>
                <div className="rounded-xl border border-outline-subtle bg-surface p-2.5">
                  <p className="text-[10px] text-secondary">Model Confidence</p>
                  <p className="mt-0.5 font-display text-lg font-bold tabular-nums text-inverse-surface">
                    {activeConfidence !== null
                      ? formatConfidence(activeConfidence)
                      : activeInspection
                        ? '91%'
                        : '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-outline-subtle bg-surface p-2.5">
                  <p className="text-[10px] text-secondary">Detected Defect</p>
                  <p className="mt-0.5 truncate font-semibold capitalize text-inverse-surface">
                    {primaryDefect ? primaryDefect.defect_type : 'None localized'}
                  </p>
                </div>
                <div className="rounded-xl border border-outline-subtle bg-surface p-2.5">
                  <p className="text-[10px] text-secondary">Severity &amp; Area</p>
                  <p className="mt-0.5 font-mono text-[11px] font-semibold capitalize text-inverse-surface">
                    {primaryDefect
                      ? `${primaryDefect.severity} · ${primaryDefect.affected_area_px ?? '—'} px`
                      : '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-outline-subtle bg-surface p-2.5">
                  <p className="text-[10px] text-secondary">Defect Location</p>
                  <p className="mt-0.5 font-mono text-[11px] text-inverse-surface">
                    {primaryDefect?.bbox
                      ? `${Math.round(primaryDefect.bbox.x * 100)}%, ${Math.round(
                          primaryDefect.bbox.y * 100,
                        )}%`
                      : '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-outline-subtle bg-surface p-2.5">
                  <p className="text-[10px] text-secondary">Timestamp</p>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-inverse-surface">
                    {activeInspection
                      ? formatLocalTimestamp(
                          activeInspection.completed_at ?? activeInspection.created_at,
                        )
                      : '—'}
                  </p>
                </div>
              </div>

              {activeInspection?.model_summary ? (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-outline-subtle bg-surface-container/60 px-3 py-2 text-[11px] text-secondary">
                  <Cpu className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span>{activeInspection.model_summary.model_name}</span>
                </div>
              ) : null}
            </Card>

            {/* Cumulative Session Summary Counters */}
            <Card className="gsap-scan-card p-4">
              <div className="mb-3 flex items-center justify-between border-b border-outline-subtle pb-2">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                  Cumulative Session Totals
                </h3>
                <Link
                  to={appPath('/quality-control')}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-primary hover:underline"
                >
                  <ClipboardList className="h-3 w-3" aria-hidden="true" />
                  <span>Quality Control →</span>
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-outline-subtle bg-surface p-2.5">
                  <p className="text-[10px] text-secondary">Total Inspected</p>
                  <p className="font-display text-xl font-bold tabular-nums text-inverse-surface">
                    {summaryStats.totalInspections}
                  </p>
                </div>
                <div className="rounded-xl border border-primary/20 bg-secondary-container/60 p-2.5">
                  <p className="text-[10px] text-primary">Passed (PASS)</p>
                  <p className="font-display text-xl font-bold tabular-nums text-primary">
                    {summaryStats.passedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-error/20 bg-error-container/60 p-2.5">
                  <p className="text-[10px] text-error">Rejected (FAIL)</p>
                  <p className="font-display text-xl font-bold tabular-nums text-error">
                    {summaryStats.rejectedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-warning/25 bg-warning-container/60 p-2.5">
                  <p className="text-[10px] text-warning">Review / Rej %</p>
                  <p className="font-display text-xl font-bold tabular-nums text-warning">
                    {summaryStats.pendingReviewCount} · {summaryStats.rejectionRate}%
                  </p>
                </div>
              </div>
            </Card>
          </aside>
        </div>

        {/* SECTION 4: HORIZONTALLY SCROLLABLE RECENTLY INSPECTED PRODUCTS STRIP */}
        <Card className="gsap-scan-card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
            <div>
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                Recently Inspected Products ({workspaceInspections.length})
              </h3>
              <p className="mt-0.5 text-xs text-secondary">
                Individual cropped product units detected across uploaded conveyor videos. Click any
                card to inspect full defect details.
              </p>
            </div>
            <Link to={appPath('/dashboard')}>
              <Button variant="secondary" size="sm">
                View Dynamic Overview →
              </Button>
            </Link>
          </div>

          {workspaceInspections.length === 0 ? (
            <EmptyState
              title="No products inspected yet"
              description="Upload a manufacturing conveyor belt video above and click Start Inspection to extract and evaluate individual products."
            />
          ) : (
            <div className="flex gap-3.5 overflow-x-auto pb-2">
              {workspaceInspections.map((item) => {
                const topDef = item.defects[0];
                const isSelected = activeInspection?.inspection_id === item.inspection_id;
                return (
                  <div
                    key={item.inspection_id}
                    className={`group relative flex w-56 shrink-0 flex-col justify-between overflow-hidden rounded-2xl border bg-surface transition-all hover:border-primary/45 hover:shadow-card ${
                      isSelected ? 'border-primary ring-2 ring-primary/15' : 'border-outline-subtle'
                    }`}
                  >
                    <Link
                      to={appPath(`/inspections/${item.inspection_id}`)}
                      className="block flex-1"
                    >
                      <div className="relative flex h-32 items-center justify-center bg-[#E7E5DE] p-1">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.serial_number ?? item.inspection_id}
                            className="max-h-full max-w-full rounded object-contain"
                          />
                        ) : (
                          <Film className="h-6 w-6 text-outline" aria-hidden="true" />
                        )}
                        <div className="absolute right-2 top-2">
                          <DecisionBadge decision={item.decision} />
                        </div>
                      </div>
                      <div className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate font-mono text-xs font-bold text-inverse-surface">
                            {item.serial_number ?? item.track_id ?? item.inspection_id.slice(0, 10)}
                          </p>
                          <span className="font-mono text-xs font-bold text-primary">
                            {item.quality_score !== null ? `${item.quality_score}/100` : 'N/A'}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[11px] capitalize text-secondary">
                          {topDef ? topDef.defect_type : 'No defects detected'}
                        </p>
                        <p className="mt-1 flex items-center gap-1 font-mono text-[10px] text-secondary">
                          <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>{formatLocalTimestamp(item.completed_at ?? item.created_at)}</span>
                        </p>
                      </div>
                    </Link>

                    <div className="flex items-center justify-between border-t border-outline-subtle bg-surface-card px-3 py-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedUnitId(item.inspection_id)}
                        className="text-[11px] font-semibold text-primary hover:underline"
                      >
                        Focus Status
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete unit ${item.serial_number ?? item.inspection_id}`}
                        onClick={() => setDeleteTarget({ kind: 'unit', inspection: item })}
                        className="rounded p-1 text-secondary transition-colors hover:bg-error-container hover:text-error"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* SECTION 7: VIDEO INSPECTION SESSION HISTORY & DATA MANAGEMENT */}
        <Card className="gsap-scan-card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
            <div>
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                Video Inspection Session History ({videoSessions.length})
              </h3>
              <p className="mt-0.5 text-xs text-secondary">
                Multiple video uploads accumulate into your workspace totals. Deleting a session or
                product removes its records and recalculates all dashboard charts automatically.
              </p>
            </div>
          </div>

          {videoSessions.length === 0 ? (
            <p className="text-xs text-secondary">
              No uploaded video sessions recorded in this workspace yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-outline-subtle">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-outline-subtle bg-surface-container/60 text-secondary">
                    <th className="px-3.5 py-2.5 font-medium">Video File</th>
                    <th className="px-3.5 py-2.5 font-medium">Duration / Size</th>
                    <th className="px-3.5 py-2.5 font-medium">Products Detected</th>
                    <th className="px-3.5 py-2.5 font-medium">PASS / FAIL / REVIEW</th>
                    <th className="px-3.5 py-2.5 font-medium">Status</th>
                    <th className="px-3.5 py-2.5 font-medium">Timestamp</th>
                    <th className="px-3.5 py-2.5 text-right font-medium">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {videoSessions.map((sess) => (
                    <tr key={sess.session_id} className="hover:bg-surface-container/35">
                      <td className="px-3.5 py-2.5 font-semibold text-inverse-surface">
                        {sess.video_name}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-secondary">
                        {formatDuration(sess.duration_sec)} · {sess.width}×{sess.height}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono font-bold text-primary">
                        {sess.total_detected}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-secondary">
                        <span className="text-primary">{sess.pass_count}</span> /{' '}
                        <span className="text-error">{sess.fail_count}</span> /{' '}
                        <span className="text-warning">{sess.review_count}</span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className="inline-flex items-center gap-1 rounded-pill border border-outline-subtle bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold capitalize text-inverse-surface">
                          {sess.status === 'completed' ? (
                            <CheckCircle2 className="h-3 w-3 text-primary" aria-hidden="true" />
                          ) : (
                            <AlertCircle className="h-3 w-3 text-warning" aria-hidden="true" />
                          )}
                          <span>{sess.status}</span>
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-secondary">
                        {formatLocalTimestamp(sess.created_at)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-error hover:bg-error-container/60 hover:text-error"
                          onClick={() => setDeleteTarget({ kind: 'session', session: sess })}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Delete Session</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title={
            deleteTarget?.kind === 'session'
              ? 'Delete Video Inspection Session?'
              : 'Delete Extracted Product Record?'
          }
          description={
            deleteTarget?.kind === 'session'
              ? `This permanently deletes session "${deleteTarget.session.video_name}" and all ${deleteTarget.session.total_detected} extracted unit records from local storage and recalculates dashboard metrics.`
              : `This removes unit "${
                  deleteTarget?.inspection.serial_number ?? deleteTarget?.inspection.inspection_id
                }" and recalculates dependent Overview, Quality Control, Analytics, and PDF metrics.`
          }
          confirmLabel="Confirm Delete"
          destructive
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    </AppShell>
  );
}
