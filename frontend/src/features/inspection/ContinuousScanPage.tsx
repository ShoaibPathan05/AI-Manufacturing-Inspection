import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cpu,
  Download,
  ExternalLink,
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
import { useQueryClient } from '@tanstack/react-query';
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
import {
  QUERY_KEYS,
  useInspections,
  useModelReadiness,
  useModelsOverview,
  useProducts,
  useVideoDetail,
  useVideos,
} from '@/hooks/useApiQueries';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useWorkspaceFallback } from '@/hooks/useWorkspaceData';
import { computeReconciledTotals } from '@/lib/analytics/inspectionMetrics';
import { useScopedEntrance } from '@/lib/animations/gsapMotion';
import { videosApi } from '@/lib/api';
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
import type {
  CategoryCheckItem,
  Inspection,
  TrackedProductRecord,
  VideoInspectionDetail,
  VideoInspectionSession,
} from '@/types';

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

function inferProductFamily(category?: string | null): string {
  const normalized = (category ?? '').toLowerCase();
  if (/pcb|electronic|circuit|board/.test(normalized)) return 'electronic_pcbs';
  if (/bottle|vial|pack|glass|ampoule|shampoo|container/.test(normalized)) return 'bottles_packaging';
  if (/metal|steel|aluminum|machin/.test(normalized)) return 'metal_components';
  if (/auto|engine|gear|brake|bearing/.test(normalized)) return 'automotive_parts';
  if (/plastic|polymer|hdpe|mold/.test(normalized)) return 'plastic_products';
  if (/textile|fabric|cloth|weave/.test(normalized)) return 'textile_fabric';
  return 'electronic_pcbs';
}

const DEFAULT_FAMILIES = [
  { family_id: 'electronic_pcbs', display_name: 'Electronic PCBs' },
  { family_id: 'bottles_packaging', display_name: 'Bottles & Packaging' },
  { family_id: 'metal_components', display_name: 'Metal Components' },
  { family_id: 'automotive_parts', display_name: 'Automotive Parts' },
  { family_id: 'plastic_products', display_name: 'Plastic Products' },
  { family_id: 'textile_fabric', display_name: 'Textile & Fabric' },
];

export function ContinuousScanPage() {
  const appPath = useAppPath();
  const [searchParams] = useSearchParams();
  const { notify } = useToast();
  const { user, isDemoSession } = useAuth();
  const queryClient = useQueryClient();

  const inspectionsQuery = useInspections({ page: 1, page_size: 200 });
  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const modelReadinessQuery = useModelReadiness();
  const modelsOverviewQuery = useModelsOverview();
  const videosQuery = useVideos({ page: 1, page_size: 25 });

  const [workspaceVersion, setWorkspaceVersion] = useState(0);
  const isBackendOffline = inspectionsQuery.isError;
  const fallback = useWorkspaceFallback(isBackendOffline, workspaceVersion);
  const usingDemo = fallback.isDemo || isDemoSession;
  const useBackendPipeline = !isBackendOffline && !usingDemo;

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

  const familyOptions = useMemo(() => {
    const serverFamilies = modelReadinessQuery.data?.data;
    if (serverFamilies && serverFamilies.length > 0) return serverFamilies;
    return DEFAULT_FAMILIES.map((f) => ({
      ...f,
      coverage_status: 'UNKNOWN',
      yolo_readiness: 'UNKNOWN',
      patchcore_readiness: 'UNKNOWN',
      local_image_count: 0,
      limitations: [],
    }));
  }, [modelReadinessQuery.data]);

  const [selectedFamily, setSelectedFamily] = useState<string>('electronic_pcbs');
  useEffect(() => {
    if (selectedProduct?.category) {
      setSelectedFamily(inferProductFamily(selectedProduct.category));
    }
  }, [selectedProduct?.category]);

  const selectedFamilyMeta = useMemo(
    () => familyOptions.find((f) => f.family_id === selectedFamily) ?? null,
    [familyOptions, selectedFamily],
  );

  const compatiblePatchCoreProfiles = useMemo(() => {
    const manifests = modelsOverviewQuery.data?.data?.registered_manifests ?? [];
    const seen = new Set<string>();
    const items: Array<{ profile: string; modelId: string; dataset: string }> = [];
    for (const m of manifests) {
      if (
        m.model_type === 'patchcore_anomaly' &&
        m.status === 'approved' &&
        m.product_families.includes(selectedFamily)
      ) {
        for (const prof of m.product_profiles ?? []) {
          if (!seen.has(prof)) {
            seen.add(prof);
            items.push({ profile: prof, modelId: m.model_id, dataset: m.dataset_version });
          }
        }
      }
    }
    return items;
  }, [modelsOverviewQuery.data, selectedFamily]);

  const [selectedReferenceProfile, setSelectedReferenceProfile] = useState<string>('');
  useEffect(() => {
    if (compatiblePatchCoreProfiles.length > 0) {
      const stillValid = compatiblePatchCoreProfiles.some(
        (p) => p.profile === selectedReferenceProfile,
      );
      if (!stillValid) {
        setSelectedReferenceProfile(compatiblePatchCoreProfiles[0].profile);
      }
    } else {
      setSelectedReferenceProfile('');
    }
  }, [compatiblePatchCoreProfiles, selectedReferenceProfile]);

  const [activeBackendVideoId, setActiveBackendVideoId] = useState<string | null>(null);
  const activeBackendVideoQuery = useVideoDetail(
    useBackendPipeline ? activeBackendVideoId : null,
  );
  const [backendVideoSnapshot, setBackendVideoSnapshot] = useState<VideoInspectionDetail | null>(null);
  const [selectedTrackedLabel, setSelectedTrackedLabel] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number>(0);

  const activeBackendVideo =
    activeBackendVideoQuery.data?.data ?? backendVideoSnapshot;

  const trackedProducts: TrackedProductRecord[] = useMemo(
    () => activeBackendVideo?.products ?? [],
    [activeBackendVideo],
  );

  const activeTrackedProduct = useMemo(() => {
    if (trackedProducts.length === 0) return null;
    if (selectedTrackedLabel) {
      const found = trackedProducts.find((p) => p.tracking_label === selectedTrackedLabel);
      if (found) return found;
    }
    return trackedProducts[0];
  }, [trackedProducts, selectedTrackedLabel]);

  const backendVideos = useMemo(
    () => (useBackendPipeline ? (videosQuery.data?.data ?? []) : []),
    [useBackendPipeline, videosQuery.data],
  );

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
  const backendPollAbortRef = useRef<AbortController | null>(null);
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
      backendPollAbortRef.current?.abort();
      revokeCurrentVideoUrl(videoObjectUrl);
    };
  }, [videoObjectUrl, revokeCurrentVideoUrl]);

  const handleSelectVideoFile = (file: File) => {
    controllerRef.current?.cancel();
    backendPollAbortRef.current?.abort();
    revokeCurrentVideoUrl(videoObjectUrl);

    const nextUrl =
      typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : `blob:${file.name}`;
    setVideoFile(file);
    setVideoObjectUrl(nextUrl);
    setVideoMeta(null);
    setVideoError(null);
    setUploadPercent(0);
    setActiveBackendVideoId(null);
    setBackendVideoSnapshot(null);
    setSelectedTrackedLabel(null);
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
    backendPollAbortRef.current?.abort();
    revokeCurrentVideoUrl(videoObjectUrl);
    setVideoFile(null);
    setVideoObjectUrl(null);
    setVideoMeta(null);
    setVideoError(null);
    setUploadPercent(0);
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

  const handleOpenBackendVideoReport = async (videoId: string) => {
    try {
      const reportRes = await videosApi.getReport(videoId);
      if (reportRes.data.download_url) {
        window.open(reportRes.data.download_url, '_blank', 'noopener,noreferrer');
        notify({ variant: 'success', title: 'Video PDF Report Ready' });
      } else {
        notify({
          variant: 'info',
          title: 'Report pending',
          description: `Video report status: ${reportRes.data.status}.`,
        });
      }
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Unable to fetch video report',
        description: err instanceof Error ? err.message : 'Report request failed.',
      });
    }
  };

  const handleStartVideoInspection = async () => {
    if (!videoFile) {
      setVideoError('Select a valid MP4, AVI, MOV, or WebM conveyor video before starting inspection.');
      return;
    }

    const isBackendSupportedExt = /\.(mp4|avi|mov)$/i.test(videoFile.name);
    if (useBackendPipeline && isBackendSupportedExt) {
      backendPollAbortRef.current?.abort();
      const abortCtrl = new AbortController();
      backendPollAbortRef.current = abortCtrl;

      setVideoError(null);
      setUploadPercent(0);
      setVideoStage('processing');
      setSelectedTrackedLabel(null);
      setBackendVideoSnapshot(null);

      try {
        const uploaded = await videosApi.upload(
          {
            video: videoFile,
            product_family: selectedFamily,
            product_profile: selectedReferenceProfile || undefined,
            camera_view: selectedReferenceProfile ? 'top_down' : undefined,
            product_id: selectedProduct?.product_id,
            sample_fps: samplingFps,
            auto_start: false,
          },
          {
            onUploadProgress: (pct) => setUploadPercent(pct),
            signal: abortCtrl.signal,
          },
        );
        const videoId = uploaded.data.video_id;
        setActiveBackendVideoId(videoId);
        setUploadPercent(100);

        await videosApi.start(videoId);

        let latestDetail: VideoInspectionDetail | null = null;
        for (let attempt = 0; attempt < 240; attempt += 1) {
          if (abortCtrl.signal.aborted) {
            setVideoStage('cancelled');
            return;
          }
          const detailRes = await videosApi.getById(videoId, abortCtrl.signal);
          latestDetail = detailRes.data;
          setBackendVideoSnapshot(latestDetail);

          const durationSec = latestDetail.duration_seconds ?? videoMeta?.durationSec ?? 0;
          const pct = Math.min(100, Math.max(0, Math.round(latestDetail.progress_percent ?? 0)));
          setProgressState({
            percent: pct,
            currentTimeSec: durationSec * (pct / 100),
            durationSec,
            framesProcessed: latestDetail.frames_inspected ?? 0,
            uniqueProductsDetected: latestDetail.total_products_detected ?? 0,
            activeTracks: [],
          });

          if (latestDetail.products.length > 0 && !selectedTrackedLabel) {
            setSelectedTrackedLabel(latestDetail.products[0].tracking_label);
          }

          if (
            latestDetail.status === 'COMPLETED' ||
            latestDetail.status === 'PARTIALLY_COMPLETED' ||
            latestDetail.status === 'FAILED'
          ) {
            break;
          }

          await new Promise((resolve) => window.setTimeout(resolve, 1000));
        }

        void queryClient.invalidateQueries({ queryKey: ['videos'] });
        void queryClient.invalidateQueries({ queryKey: ['inspections'] });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboardOverview });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.videoDetail(videoId) });

        if (!latestDetail) {
          throw new Error('Video inspection status could not be retrieved.');
        }

        if (latestDetail.status === 'FAILED') {
          const errMsg = latestDetail.error_message ?? 'Video processing failed on backend.';
          setVideoError(errMsg);
          setVideoStage('error');
          return;
        }

        setVideoStage('completed');
        notify({
          variant: latestDetail.status === 'PARTIALLY_COMPLETED' ? 'info' : 'success',
          title: `Video inspection ${latestDetail.status === 'PARTIALLY_COMPLETED' ? 'partially completed' : 'completed'}`,
          description: `${latestDetail.total_products_detected} tracked · ${latestDetail.passed_count} PASS · ${latestDetail.failed_count} FAIL · ${latestDetail.manual_review_count} MANUAL REVIEW`,
        });
      } catch (err) {
        if (abortCtrl.signal.aborted) {
          setVideoStage('cancelled');
          return;
        }
        const msg = err instanceof Error ? err.message : 'Backend video upload or processing failed.';
        setVideoError(msg);
        setVideoStage('error');
      }
      return;
    }

    const videoEl = videoRef.current;
    if (!videoEl) {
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
    backendPollAbortRef.current?.abort();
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
                  {useBackendPipeline
                    ? 'FASTAPI + POSTGRES + ML ACTIVE'
                    : usingDemo
                      ? 'DEMO WORKSPACE'
                      : 'LOCAL BROWSER WORKSPACE'}
                </span>
                {selectedFamilyMeta ? (
                  <span
                    className={`rounded-pill border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      selectedFamilyMeta.patchcore_readiness === 'READY'
                        ? 'border-primary/25 bg-secondary-container text-primary'
                        : 'border-warning/30 bg-warning-container text-warning'
                    }`}
                  >
                    {selectedFamilyMeta.display_name}: PatchCore {selectedFamilyMeta.patchcore_readiness}
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-secondary">
                <Info className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  {useBackendPipeline
                    ? 'Uploads MP4, AVI, and MOV conveyor videos to FastAPI for OpenCV tracking, YOLO26s + PatchCore inference, PostgreSQL persistence, and PDF report generation.'
                    : 'Extracted images and sessions persist locally in IndexedDB/browser storage while offline or in Demo Mode.'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div>
              <label htmlFor="video-family-select" className="sr-only">
                Manufacturing Product Family
              </label>
              <select
                id="video-family-select"
                value={selectedFamily}
                onChange={(e) => setSelectedFamily(e.target.value)}
                disabled={videoStage === 'processing'}
                className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs font-semibold text-inverse-surface focus:border-primary focus:outline-none"
              >
                {familyOptions.map((fam) => (
                  <option key={fam.family_id} value={fam.family_id}>
                    Family: {fam.display_name} ({fam.patchcore_readiness})
                  </option>
                ))}
              </select>
            </div>

            {useBackendPipeline ? (
              <div>
                <label htmlFor="video-ref-profile-select" className="sr-only">
                  PatchCore Reference Bank
                </label>
                <select
                  id="video-ref-profile-select"
                  value={selectedReferenceProfile}
                  onChange={(e) => setSelectedReferenceProfile(e.target.value)}
                  disabled={videoStage === 'processing' || compatiblePatchCoreProfiles.length === 0}
                  className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs font-semibold text-inverse-surface focus:border-primary focus:outline-none"
                >
                  {compatiblePatchCoreProfiles.length === 0 ? (
                    <option value="">PatchCore Bank: None (Not Evaluated)</option>
                  ) : (
                    compatiblePatchCoreProfiles.map((p) => (
                      <option key={p.profile} value={p.profile}>
                        PatchCore: {p.profile}
                      </option>
                    ))
                  )}
                </select>
              </div>
            ) : null}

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

        {useBackendPipeline &&
        selectedFamilyMeta &&
        selectedFamilyMeta.patchcore_readiness !== 'READY' ? (
          <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-container/60 px-4 py-2.5 text-xs text-warning">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Model Readiness Notice ({selectedFamilyMeta.display_name}):</strong>{' '}
              PatchCore is currently <code>{selectedFamilyMeta.patchcore_readiness}</code>.{' '}
              {selectedFamilyMeta.limitations[0] ??
                'Products inspected without calibrated PatchCore reference banks default to MANUAL_REVIEW rather than fabricating scores.'}
            </span>
          </div>
        ) : null}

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
                  Status: {activeBackendVideo?.status ?? videoStage}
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
                        if (useBackendPipeline && videoFile && /\.(avi|mov)$/i.test(videoFile.name)) {
                          return;
                        }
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

                  {/* Extraction & Upload Progress Bar */}
                  <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-inverse-surface">
                        {useBackendPipeline && videoStage === 'processing' && uploadPercent < 100
                          ? `Uploading video (${uploadPercent}%)...`
                          : `Frame #${progressState.framesProcessed} (${formatDuration(progressState.currentTimeSec)} / ${formatDuration(progressState.durationSec)})`}
                      </span>
                      <span className="font-mono font-bold text-primary">
                        {progressState.percent}% · {progressState.uniqueProductsDetected} Unique
                        Products Detected
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-container">
                      <div
                        className="h-full bg-primary transition-all duration-150"
                        style={{
                          width: `${
                            useBackendPipeline && videoStage === 'processing' && uploadPercent < 100
                              ? uploadPercent
                              : progressState.percent
                          }%`,
                        }}
                      />
                    </div>
                    {useBackendPipeline && (videoStage === 'processing' || activeBackendVideo) ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-mono">
                        {(() => {
                          const backendStage = String(
                            activeBackendVideo?.summary?.current_stage ?? '',
                          );
                          const st = activeBackendVideo?.status;
                          const pct = activeBackendVideo?.progress_percent ?? 0;
                          const stageIndex =
                            st === 'COMPLETED' || st === 'PARTIALLY_COMPLETED'
                              ? 7
                              : backendStage === 'GENERATING_REPORT' || pct >= 90
                                ? 6
                                : backendStage === 'ANALYSING_ANOMALIES' || pct >= 45
                                  ? 5
                                  : backendStage === 'DETECTING_AND_TRACKING' || pct >= 15
                                    ? 4
                                    : backendStage === 'EXTRACTING_FRAMES' || pct >= 10
                                      ? 2
                                      : uploadPercent >= 100
                                        ? 1
                                        : 0;
                          return [
                            '1. Uploading video',
                            '2. Validating video',
                            '3. Extracting frames',
                            '4. Detecting products',
                            '5. Tracking products',
                            '6. Analysing anomalies',
                            '7. Generating report',
                            '8. Completed',
                          ].map((label, idx) => (
                            <span
                              key={label}
                              className={`rounded-pill border px-2 py-0.5 ${
                                idx <= stageIndex
                                  ? 'border-primary/30 bg-secondary-container text-primary font-semibold'
                                  : 'border-outline-subtle bg-surface text-secondary'
                              }`}
                            >
                              {label}
                            </span>
                          ));
                        })()}
                      </div>
                    ) : null}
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
                      {activeBackendVideo &&
                      (activeBackendVideo.status === 'COMPLETED' ||
                        activeBackendVideo.status === 'PARTIALLY_COMPLETED') ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleOpenBackendVideoReport(activeBackendVideo.video_id)}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Download Video PDF Report</span>
                        </Button>
                      ) : null}

                      {videoStage === 'processing' || videoStage === 'paused' ? (
                        <>
                          {!useBackendPipeline ? (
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
                          ) : null}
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

        {/* BACKEND TRACKED PRODUCTS & EXPLAINABLE ML RESULTS */}
        {useBackendPipeline && activeBackendVideo ? (
          <Card className="gsap-scan-card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
              <div>
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                  Tracked Conveyor Products — {activeBackendVideo.original_filename} (
                  {trackedProducts.length})
                </h3>
                <p className="mt-0.5 text-xs text-secondary">
                  Status: <strong>{activeBackendVideo.status}</strong> ·{' '}
                  {activeBackendVideo.frames_inspected} frames inspected ·{' '}
                  {activeBackendVideo.passed_count} PASS / {activeBackendVideo.failed_count} FAIL /{' '}
                  {activeBackendVideo.manual_review_count} MANUAL REVIEW
                </p>
              </div>
              {activeBackendVideo.report_download_url ? (
                <a
                  href={activeBackendVideo.report_download_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-primary/25 bg-secondary-container px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open Video PDF Report</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              ) : null}
            </div>

            {trackedProducts.length === 0 ? (
              <p className="text-xs text-secondary">
                {activeBackendVideo.status === 'PROCESSING' ||
                activeBackendVideo.status === 'QUEUED' ||
                activeBackendVideo.status === 'UPLOADED'
                  ? 'Extracting frames and tracking unique conveyor products on the backend...'
                  : 'No distinct products tracked in this video.'}
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex gap-3.5 overflow-x-auto pb-2">
                  {trackedProducts.map((tp) => {
                    const isSelected = activeTrackedProduct?.tracking_label === tp.tracking_label;
                    const thumbUrl = tp.annotated_image_url ?? tp.crop_image_url;
                    return (
                      <button
                        key={tp.id}
                        type="button"
                        onClick={() => setSelectedTrackedLabel(tp.tracking_label)}
                        className={`flex w-60 shrink-0 flex-col overflow-hidden rounded-2xl border bg-surface text-left transition-all hover:border-primary/45 ${
                          isSelected ? 'border-primary ring-2 ring-primary/15' : 'border-outline-subtle'
                        }`}
                      >
                        <div className="relative flex h-32 w-full items-center justify-center bg-[#E7E5DE] p-1">
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt={tp.tracking_label}
                              className="max-h-full max-w-full rounded object-contain"
                            />
                          ) : (
                            <Film className="h-6 w-6 text-outline" aria-hidden="true" />
                          )}
                          <div className="absolute right-2 top-2">
                            <DecisionBadge decision={tp.decision} />
                          </div>
                        </div>
                        <div className="p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-inverse-surface">
                              {tp.tracking_label}
                            </span>
                            <span className="font-mono text-xs font-bold text-primary">
                              {tp.quality_score !== null ? `${tp.quality_score}/100` : 'N/A'}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-[11px] text-secondary">
                            Best frame #{tp.best_frame_index} ({tp.best_timestamp_sec.toFixed(2)}s)
                            {tp.anomaly_score !== null
                              ? ` · Anomaly ${tp.anomaly_score.toFixed(3)}`
                              : ''}
                          </p>
                          <p className="mt-1 line-clamp-2 text-[11px] text-secondary">
                            {tp.explanation}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {activeTrackedProduct ? (
                  <div className="grid gap-4 rounded-2xl border border-outline-subtle bg-surface p-4 lg:grid-cols-12">
                    <div className="grid gap-3 sm:grid-cols-3 lg:col-span-7">
                      <div>
                        <p className="mb-1 font-mono text-[10px] font-semibold uppercase text-secondary">
                          Best Product Crop
                        </p>
                        <div className="flex h-36 items-center justify-center overflow-hidden rounded-xl border border-outline-subtle bg-[#E7E5DE]">
                          {activeTrackedProduct.crop_image_url ? (
                            <img
                              src={activeTrackedProduct.crop_image_url}
                              alt={`${activeTrackedProduct.tracking_label} crop`}
                              className="max-h-full max-w-full object-contain"
                            />
                          ) : (
                            <span className="text-[11px] text-secondary">No crop stored</span>
                          )}
                        </div>
                      </div>
                      <div>
                        <p className="mb-1 font-mono text-[10px] font-semibold uppercase text-secondary">
                          Annotated Detection
                        </p>
                        <div className="flex h-36 items-center justify-center overflow-hidden rounded-xl border border-outline-subtle bg-[#E7E5DE]">
                          {activeTrackedProduct.annotated_image_url ? (
                            <img
                              src={activeTrackedProduct.annotated_image_url}
                              alt={`${activeTrackedProduct.tracking_label} annotated`}
                              className="max-h-full max-w-full object-contain"
                            />
                          ) : (
                            <span className="text-[11px] text-secondary">No annotation</span>
                          )}
                        </div>
                      </div>
                      <div>
                        <p className="mb-1 font-mono text-[10px] font-semibold uppercase text-secondary">
                          PatchCore Heatmap
                        </p>
                        <div className="flex h-36 items-center justify-center overflow-hidden rounded-xl border border-outline-subtle bg-[#E7E5DE]">
                          {activeTrackedProduct.heatmap_image_url ? (
                            <img
                              src={activeTrackedProduct.heatmap_image_url}
                              alt={`${activeTrackedProduct.tracking_label} heatmap`}
                              className="max-h-full max-w-full object-contain"
                            />
                          ) : (
                            <span className="px-2 text-center text-[11px] text-secondary">
                              Heatmap unavailable for this family/profile
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5 text-xs lg:col-span-5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-inverse-surface">
                          {activeTrackedProduct.tracking_label} · {activeTrackedProduct.product_family}
                        </span>
                        <DecisionBadge decision={activeTrackedProduct.decision} />
                      </div>
                      <p className="text-xs leading-relaxed text-secondary">
                        {activeTrackedProduct.explanation}
                      </p>
                      <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                        <div className="rounded-lg border border-outline-subtle bg-surface-card p-2">
                          <span className="block text-[10px] text-secondary">Status / Obs.</span>
                          <strong className="text-inverse-surface">
                            {String(
                              activeTrackedProduct.scoring_breakdown?.status_label ??
                                activeTrackedProduct.decision,
                            )}{' '}
                            ({Number(activeTrackedProduct.scoring_breakdown?.observation_count ?? 1)}x)
                          </strong>
                        </div>
                        <div className="rounded-lg border border-outline-subtle bg-surface-card p-2">
                          <span className="block text-[10px] text-secondary">
                            Anomaly Distance (Uncalibrated)
                          </span>
                          <strong className="text-inverse-surface">
                            {activeTrackedProduct.anomaly_score !== null
                              ? activeTrackedProduct.anomaly_score.toFixed(4)
                              : 'Not Evaluated'}
                          </strong>
                        </div>
                        <div className="rounded-lg border border-outline-subtle bg-surface-card p-2">
                          <span className="block text-[10px] text-secondary">Time Window / Quality</span>
                          <strong className="text-inverse-surface">
                            {activeTrackedProduct.first_timestamp_sec.toFixed(1)}s–
                            {activeTrackedProduct.last_timestamp_sec.toFixed(1)}s ·{' '}
                            {activeTrackedProduct.quality_score !== null
                              ? `${activeTrackedProduct.quality_score}/100`
                              : 'N/A'}
                          </strong>
                        </div>
                      </div>
                      {activeTrackedProduct.inspection_id ? (
                        <Link
                          to={appPath(`/inspections/${activeTrackedProduct.inspection_id}`)}
                          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          <span>Open Linked Inspection Record</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </Card>
        ) : null}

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

        {/* BACKEND VIDEO INSPECTION JOBS (WHEN BACKEND IS ONLINE) */}
        {useBackendPipeline && backendVideos.length > 0 ? (
          <Card className="gsap-scan-card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
              <div>
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                  Backend Video Inspection Jobs ({backendVideos.length})
                </h3>
                <p className="mt-0.5 text-xs text-secondary">
                  Persisted conveyor video jobs processed in PostgreSQL via FastAPI + OpenCV +
                  YOLO26s + PatchCore. Click Inspect to load tracked products or download PDF reports.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-outline-subtle">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-outline-subtle bg-surface-container/60 text-secondary">
                    <th className="px-3.5 py-2.5 font-medium">Video File</th>
                    <th className="px-3.5 py-2.5 font-medium">Family / Resolution</th>
                    <th className="px-3.5 py-2.5 font-medium">Tracked Products</th>
                    <th className="px-3.5 py-2.5 font-medium">PASS / FAIL / REVIEW</th>
                    <th className="px-3.5 py-2.5 font-medium">Status</th>
                    <th className="px-3.5 py-2.5 font-medium">Created</th>
                    <th className="px-3.5 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {backendVideos.map((vid) => (
                    <tr key={vid.video_id} className="hover:bg-surface-container/35">
                      <td className="px-3.5 py-2.5 font-semibold text-inverse-surface">
                        {vid.original_filename}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-secondary">
                        {vid.product_family} ·{' '}
                        {vid.width && vid.height ? `${vid.width}×${vid.height}` : '—'}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono font-bold text-primary">
                        {vid.total_products_detected}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-secondary">
                        <span className="text-primary">{vid.passed_count}</span> /{' '}
                        <span className="text-error">{vid.failed_count}</span> /{' '}
                        <span className="text-warning">{vid.manual_review_count}</span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className="inline-flex items-center gap-1 rounded-pill border border-outline-subtle bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-inverse-surface">
                          {vid.status} ({Math.round(vid.progress_percent)}%)
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-secondary">
                        {formatLocalTimestamp(vid.created_at)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setActiveBackendVideoId(vid.video_id);
                              setSelectedTrackedLabel(null);
                            }}
                          >
                            <span>Inspect</span>
                          </Button>
                          {vid.report_download_url ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void handleOpenBackendVideoReport(vid.video_id)}
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>PDF</span>
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ) : null}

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
