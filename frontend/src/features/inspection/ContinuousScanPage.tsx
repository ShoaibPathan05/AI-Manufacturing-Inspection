import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Pause,
  Play,
  Plus,
  Upload,
  VideoOff,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CameraCapture, DefectOverlay, FileDropzone } from '@/components/inspection';
import { AppShell } from '@/components/layout';
import {
  Button,
  Card,
  DecisionBadge,
  DemoDataBanner,
  ErrorState,
} from '@/components/ui';
import { BatchFormModal } from '@/features/batches/BatchFormModal';
import {
  useBatches,
  useCreateBatch,
  useInspections,
  useProducts,
  useSubmitInspection,
} from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useToast } from '@/hooks/useToast';
import { inspectionsApi } from '@/lib/api';
import {
  DEMO_CONVEYOR_BBOXES,
  SYNTHETIC_BATCHES,
  SYNTHETIC_CONVEYOR_IMAGE,
  SYNTHETIC_INSPECTIONS,
  SYNTHETIC_PRODUCTS,
} from '@/lib/demo/syntheticData';
import type { BatchFormValues } from '@/lib/schemas/forms';
import type { Inspection, InspectionStatus } from '@/types';

type ViewportMode = 'upload' | 'webcam' | 'preview';

const LINE_OPTIONS = [
  { id: 'LINE-01', label: 'Line 01 — Primary Conveyor', camera: 'CAM-01' },
  { id: 'LINE-02', label: 'Line 02 — Secondary Sterile', camera: 'CAM-02' },
];

export function ContinuousScanPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { notify } = useToast();
  const { demoPreviewEnabled } = useDemoMode();

  const initialProductId = searchParams.get('productId') ?? '';
  const initialBatchId = searchParams.get('batchId') ?? '';
  const urlMode = searchParams.get('mode');
  const resolvedInitialMode: ViewportMode =
    urlMode === 'webcam' || urlMode === 'preview' || urlMode === 'upload' ? urlMode : 'upload';

  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const batchesQuery = useBatches({ page: 1, page_size: 50 });
  const inspectionsQuery = useInspections({ page: 1, page_size: 12 });
  const submitMutation = useSubmitInspection();
  const createBatchMutation = useCreateBatch();

  const isBackendOffline = inspectionsQuery.isError;
  const usingDemo = isBackendOffline && demoPreviewEnabled;

  const products = useMemo(
    () =>
      productsQuery.data?.data ??
      (productsQuery.isError && demoPreviewEnabled ? SYNTHETIC_PRODUCTS : []),
    [productsQuery.data, productsQuery.isError, demoPreviewEnabled],
  );
  const batches = useMemo(
    () =>
      batchesQuery.data?.data ??
      (batchesQuery.isError && demoPreviewEnabled ? SYNTHETIC_BATCHES : []),
    [batchesQuery.data, batchesQuery.isError, demoPreviewEnabled],
  );
  const streamItems = useMemo(
    () =>
      inspectionsQuery.data?.data ?? (usingDemo ? SYNTHETIC_INSPECTIONS : []),
    [inspectionsQuery.data, usingDemo],
  );

  const [selectedLineId, setSelectedLineId] = useState('LINE-01');
  const [isPaused, setIsPaused] = useState(false);
  const [viewportMode, setViewportMode] = useState<ViewportMode>(resolvedInitialMode);

  useEffect(() => {
    if (urlMode === 'webcam' || urlMode === 'preview' || urlMode === 'upload') {
      setViewportMode(urlMode);
    }
  }, [urlMode]);
  const [selectedProductId, setSelectedProductId] = useState(initialProductId);
  const [selectedBatchId, setSelectedBatchId] = useState(initialBatchId);
  const [serialNumber, setSerialNumber] = useState('');
  const [barcodeValue, setBarcodeValue] = useState('');
  const [operatorNote, setOperatorNote] = useState('');
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [selectedStreamId, setSelectedStreamId] = useState<string | null>(null);

  // Upload + Async Polling Lifecycle State
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [lifecycleStatus, setLifecycleStatus] = useState<InspectionStatus | 'uploading' | null>(
    null,
  );
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [pollingInspection, setPollingInspection] = useState<Inspection | null>(null);

  const pollCancelledRef = useRef(false);
  const uploadAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      pollCancelledRef.current = true;
      uploadAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!selectedProductId && products.length > 0) {
      setSelectedProductId(products[0].product_id);
    }
  }, [products, selectedProductId]);

  const productBatches = useMemo(() => {
    if (!selectedProductId) return batches;
    const filtered = batches.filter((b) => b.product_id === selectedProductId);
    return filtered.length > 0 ? filtered : batches;
  }, [batches, selectedProductId]);

  const activeLine = LINE_OPTIONS.find((line) => line.id === selectedLineId) ?? LINE_OPTIONS[0];
  const selectedStreamItem =
    streamItems.find((item) => item.inspection_id === selectedStreamId) ?? streamItems[0] ?? null;

  const counters = useMemo(() => {
    if (usingDemo) {
      return { passed: 1234, scratches: 14, cracks: 5, dents: 7 };
    }
    let passed = 0;
    let scratches = 0;
    let cracks = 0;
    let dents = 0;
    for (const item of streamItems) {
      if (item.decision === 'PASS') passed += 1;
      for (const defect of item.defects) {
        const lower = defect.defect_type.toLowerCase();
        if (lower.includes('scratch')) scratches += 1;
        else if (lower.includes('crack')) cracks += 1;
        else if (lower.includes('dent')) dents += 1;
      }
    }
    return { passed, scratches, cracks, dents };
  }, [streamItems, usingDemo]);

  const handleCreateInlineBatch = async (values: BatchFormValues) => {
    if (batchesQuery.isError) {
      notify({
        variant: 'error',
        title: 'Backend unavailable',
        description: 'Start the FastAPI backend to create a new production batch.',
      });
      return;
    }

    try {
      const created = await createBatchMutation.mutateAsync({
        product_id: values.product_id,
        batch_code: values.batch_code,
        production_line_id: values.production_line_id || undefined,
        planned_quantity:
          typeof values.planned_quantity === 'number' ? values.planned_quantity : undefined,
        status: values.status,
        started_at: values.started_at ? new Date(values.started_at).toISOString() : undefined,
      });
      setSelectedProductId(created.data.product_id);
      setSelectedBatchId(created.data.batch_id);
      setBatchModalOpen(false);
      notify({
        variant: 'success',
        title: 'Batch created & selected',
        description: `Linked inspection to ${created.data.batch_code}.`,
      });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Failed to create batch',
        description: err instanceof Error ? err.message : 'Request failed.',
      });
    }
  };

  const pollInspectionStatus = async (inspectionId: string, signal: AbortSignal) => {
    pollCancelledRef.current = false;
    const maxAttempts = 25;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (pollCancelledRef.current || signal.aborted) return;

      try {
        const res = await inspectionsApi.getById(inspectionId, signal);
        if (pollCancelledRef.current || signal.aborted) return;

        setPollingInspection(res.data);
        setLifecycleStatus(res.data.status);

        if (res.data.status === 'completed') {
          inspectionsQuery.refetch();
          notify({
            variant: 'success',
            title: `Inspection Completed (${res.data.decision ?? 'Pending'})`,
            description: `Redirecting to result ${inspectionId.slice(0, 8)}...`,
          });
          navigate(`/inspections/${res.data.inspection_id}`);
          return;
        }

        if (res.data.status === 'failed') {
          setLifecycleError(
            res.data.model_summary?.warnings?.[0] ??
              'AI inference failed on the backend. Retry with a clearer image.',
          );
          return;
        }
      } catch (err) {
        if (pollCancelledRef.current || signal.aborted) return;
        if (attempt >= maxAttempts - 1) {
          setLifecycleStatus('failed');
          setLifecycleError(
            err instanceof Error ? err.message : 'Timed out polling inspection status.',
          );
          return;
        }
      }

      await new Promise((resolve) => window.setTimeout(resolve, 1200));
    }

    if (!pollCancelledRef.current && !signal.aborted) {
      setLifecycleStatus('failed');
      setLifecycleError('Inspection polling timed out. Open Quality Control to check later.');
    }
  };

  const handleSubmitInspection = async (fileToUpload: File | null, source: 'upload' | 'webcam') => {
    setFormError(null);
    setLifecycleError(null);

    if (!selectedProductId) {
      setFormError('Select a product profile before starting inspection.');
      return;
    }
    if (!fileToUpload) {
      setFormError('Upload or capture a product image before starting inspection.');
      return;
    }

    const abortController = new AbortController();
    uploadAbortRef.current = abortController;
    setUploadProgress(0);
    setLifecycleStatus('uploading');
    setPollingInspection(null);

    try {
      const response = await submitMutation.mutateAsync({
        payload: {
          product_id: selectedProductId,
          image: fileToUpload,
          batch_id: selectedBatchId || undefined,
          serial_number: serialNumber.trim() || undefined,
          barcode_value: barcodeValue.trim() || undefined,
          production_line_id: selectedLineId,
          camera_id: activeLine.camera,
          captured_at: new Date().toISOString(),
          source,
          operator_note: operatorNote.trim() || undefined,
        },
        onUploadProgress: (pct) => setUploadProgress(pct),
        signal: abortController.signal,
      });

      setUploadProgress(100);
      setLifecycleStatus(response.data.status);
      notify({
        variant: 'info',
        title: `Inspection ${response.data.status.toUpperCase()} (HTTP 202)`,
        description: `Tracking ID ${response.data.inspection_id}`,
      });

      await pollInspectionStatus(response.data.inspection_id, abortController.signal);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to submit image to inspection backend.';
      setLifecycleStatus('failed');
      setLifecycleError(message);
      notify({
        variant: 'error',
        title: 'Inspection submission failed',
        description: message,
      });
    }
  };

  const handleCancelProcessing = () => {
    uploadAbortRef.current?.abort();
    pollCancelledRef.current = true;
    setLifecycleStatus(null);
    setUploadProgress(null);
    setLifecycleError(null);
    notify({
      variant: 'info',
      title: 'Inspection tracking cancelled',
      description: 'Stopped waiting on client. You may adjust inputs or return to dashboard.',
    });
  };

  const isBusy =
    lifecycleStatus === 'uploading' ||
    lifecycleStatus === 'queued' ||
    lifecycleStatus === 'processing';

  return (
    <AppShell
      title="Continuous Scanning & New Inspection"
      breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'New Inspection' }]}
      activeProductLabel={
        products.find((p) => p.product_id === selectedProductId)?.product_code ?? 'Station Ready'
      }
    >
      <DemoDataBanner
        isBackendOffline={isBackendOffline}
        contextLabel="Live unit stream and camera viewport"
      />

      {/* Top Control Strip */}
      <Card className="mb-6 flex flex-wrap items-center justify-between gap-3 p-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="scan-line-select" className="text-xs font-semibold text-secondary">
            Camera Line:
          </label>
          <select
            id="scan-line-select"
            value={selectedLineId}
            onChange={(e) => setSelectedLineId(e.target.value)}
            className="h-9 rounded-xl border border-outline/25 bg-surface-container/60 px-3 text-xs font-semibold text-inverse-surface focus:border-primary focus:outline-none"
          >
            {LINE_OPTIONS.map((line) => (
              <option key={line.id} value={line.id}>
                {line.label}
              </option>
            ))}
          </select>

          <span className="font-mono text-xs text-secondary">
            {usingDemo && !isPaused
              ? 'Demo preview: 42 units/min · 12ms inference'
              : isPaused
                ? 'Line paused by operator'
                : 'No live IP camera connected — Upload / Webcam active'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setIsPaused((prev) => !prev);
              notify({
                variant: 'info',
                title: isPaused ? `${activeLine.id} Resumed` : `${activeLine.id} Paused`,
                description: 'Local station viewport state updated.',
              });
            }}
          >
            {isPaused ? (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resume {activeLine.id}</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause {activeLine.id}</span>
              </>
            )}
          </Button>

          <Link to="/product-report">
            <Button variant="primary" size="sm">
              <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Inspect Defect Log</span>
            </Button>
          </Link>
        </div>
      </Card>

      {/* Main 2-Column Viewport + Live Unit Stream */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Optical Viewport & New Inspection Workflow */}
        <div className="space-y-5 xl:col-span-8">
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    viewportMode === 'webcam' || !isBackendOffline ? 'bg-primary' : 'bg-warning'
                  }`}
                  aria-hidden="true"
                />
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Overhead Optical Viewport — {activeLine.camera}
                </h2>
              </div>

              {/* Mode Switcher Tabs */}
              <div
                role="tablist"
                aria-label="Inspection input mode"
                className="inline-flex rounded-pill border border-outline-subtle bg-surface-container/60 p-1"
              >
                {(
                  [
                    { id: 'upload', label: 'Image Upload', icon: Upload },
                    { id: 'webcam', label: 'Webcam', icon: Camera },
                    { id: 'preview', label: 'Demo Preview' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={viewportMode === tab.id}
                    onClick={() => setViewportMode(tab.id)}
                    className={`rounded-pill px-3 py-1 text-xs font-semibold transition-colors ${
                      viewportMode === tab.id
                        ? 'bg-primary text-white'
                        : 'text-secondary hover:text-inverse-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Product & Batch Selection (shared for Upload & Webcam) */}
            {viewportMode !== 'preview' ? (
              <div className="mb-4 space-y-3 rounded-xl border border-outline-subtle bg-surface p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="scan-product"
                      className="mb-1 block text-xs font-semibold text-inverse-surface"
                    >
                      Product Profile *
                    </label>
                    <select
                      id="scan-product"
                      value={selectedProductId}
                      onChange={(e) => {
                        setSelectedProductId(e.target.value);
                        setSelectedBatchId('');
                        setFormError(null);
                      }}
                      className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                    >
                      <option value="">Select product profile...</option>
                      {products.map((product) => (
                        <option key={product.product_id} value={product.product_id}>
                          {product.name} ({product.product_code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label
                        htmlFor="scan-batch"
                        className="text-xs font-semibold text-inverse-surface"
                      >
                        Production Batch (optional)
                      </label>
                      <button
                        type="button"
                        onClick={() => setBatchModalOpen(true)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>New Batch</span>
                      </button>
                    </div>
                    <select
                      id="scan-batch"
                      value={selectedBatchId}
                      onChange={(e) => setSelectedBatchId(e.target.value)}
                      className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                    >
                      <option value="">No batch linked</option>
                      {productBatches.map((batch) => (
                        <option key={batch.batch_id} value={batch.batch_id}>
                          {batch.batch_code} ({batch.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="scan-serial"
                      className="mb-1 block text-xs font-semibold text-inverse-surface"
                    >
                      Serial Number (optional)
                    </label>
                    <input
                      id="scan-serial"
                      type="text"
                      placeholder="e.g. VL-2026-8845"
                      value={serialNumber}
                      onChange={(e) => setSerialNumber(e.target.value)}
                      className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="scan-barcode"
                      className="mb-1 block text-xs font-semibold text-inverse-surface"
                    >
                      Barcode Value (optional)
                    </label>
                    <input
                      id="scan-barcode"
                      type="text"
                      placeholder="e.g. 0890123456789"
                      value={barcodeValue}
                      onChange={(e) => setBarcodeValue(e.target.value)}
                      className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="scan-note"
                      className="mb-1 block text-xs font-semibold text-inverse-surface"
                    >
                      Operator Notes (optional)
                    </label>
                    <input
                      id="scan-note"
                      type="text"
                      placeholder="Shift or lighting observation..."
                      value={operatorNote}
                      onChange={(e) => setOperatorNote(e.target.value)}
                      className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            ) : null}

            {viewportMode === 'upload' ? (
              <div className="space-y-4">
                <FileDropzone
                  file={stagedFile}
                  onFileSelect={(file) => {
                    setStagedFile(file);
                    setFormError(null);
                  }}
                  title="Drop product inspection image here, or click to browse"
                  helperText="Supports PNG, JPG, WEBP, TIFF up to 25 MB · Submits to POST /api/v1/inspections"
                />

                {formError ? (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-xl border border-error/25 bg-error-container/50 px-3 py-2 text-xs text-error"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{formError}</span>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate('/dashboard')}
                  >
                    Return to Dashboard
                  </Button>

                  <div className="flex items-center gap-2.5">
                    {isBusy ? (
                      <Button variant="secondary" onClick={handleCancelProcessing}>
                        Cancel
                      </Button>
                    ) : null}
                    <Button
                      variant="primary"
                      disabled={isBusy}
                      onClick={() => handleSubmitInspection(stagedFile, 'upload')}
                    >
                      {isBusy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>
                            {lifecycleStatus === 'uploading'
                              ? 'Uploading Image...'
                              : 'Processing Inspection...'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Camera className="h-4 w-4" aria-hidden="true" />
                          <span>Start Inspection</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            {viewportMode === 'webcam' ? (
              <CameraCapture
                disabled={isBusy}
                onCapture={(file) => handleSubmitInspection(file, 'webcam')}
              />
            ) : null}

            {viewportMode === 'preview' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/25 bg-warning-container/50 px-3 py-2 text-xs text-warning">
                  <span className="flex items-center gap-1.5 font-medium">
                    <VideoOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Hardware RTSP/IP camera feed is not connected. Showing explicitly labeled demo
                      image preview with sample bounding boxes.
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewportMode('upload')}
                    className="font-semibold text-primary hover:underline"
                  >
                    Upload real image →
                  </button>
                </div>

                {demoPreviewEnabled ? (
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-outline-subtle bg-inverse-surface">
                    <img
                      src={SYNTHETIC_CONVEYOR_IMAGE}
                      alt="Demo conveyor optical preview"
                      className={`h-full w-full object-cover ${isPaused ? 'opacity-75 grayscale-[25%]' : ''}`}
                    />
                    {DEMO_CONVEYOR_BBOXES.map((box) => {
                      const toneClasses =
                        box.tone === 'pass'
                          ? 'border-primary bg-primary/10'
                          : box.tone === 'fail'
                            ? 'border-error bg-error/15'
                            : 'border-warning bg-warning/15';
                      const badgeClasses =
                        box.tone === 'pass'
                          ? 'bg-secondary-container text-primary'
                          : box.tone === 'fail'
                            ? 'bg-error text-white'
                            : 'bg-warning text-white';

                      return (
                        <div
                          key={box.id}
                          style={{
                            left: `${box.bbox.x * 100}%`,
                            top: `${box.bbox.y * 100}%`,
                            width: `${box.bbox.width * 100}%`,
                            height: `${box.bbox.height * 100}%`,
                          }}
                          className={`absolute border-2 ${toneClasses}`}
                        >
                          <span
                            className={`absolute -top-5 left-0 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] font-bold shadow-card ${badgeClasses}`}
                          >
                            {box.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <ErrorState
                    title="Camera & Demo Preview Disabled"
                    message="Enable Demo Preview or switch to Image Upload / Webcam to inspect a product image."
                  />
                )}
              </div>
            ) : null}

            {/* Upload Progress & Async Inspection Status Tracker */}
            {lifecycleStatus ? (
              <div className="mt-5 rounded-xl border border-outline-subtle bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {lifecycleStatus === 'completed' ? (
                      <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
                    ) : lifecycleStatus === 'failed' ? (
                      <XCircle className="h-4 w-4 text-error" aria-hidden="true" />
                    ) : (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                    )}
                    <span className="font-display text-sm font-semibold capitalize text-inverse-surface">
                      Inspection State: {lifecycleStatus}
                    </span>
                  </div>

                  {pollingInspection ? (
                    <Link to={`/inspections/${pollingInspection.inspection_id}`}>
                      <Button variant="primary" size="sm">
                        <span>Open Full Inspection Result</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </Link>
                  ) : null}
                </div>

                {uploadProgress !== null && lifecycleStatus === 'uploading' ? (
                  <div className="mt-3 space-y-1">
                    <div className="flex justify-between font-mono text-[11px] text-secondary">
                      <span>Uploading multipart payload...</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-container">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                ) : null}

                {(lifecycleStatus === 'queued' || lifecycleStatus === 'processing') ? (
                  <p className="mt-2 text-xs text-secondary">
                    Backend accepted image (HTTP 202) and is running AI defect/anomaly inference.
                    Polling status endpoint...
                  </p>
                ) : null}

                {lifecycleError ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-error/25 bg-error-container/40 px-3 py-2">
                    <p className="text-xs font-medium text-error">{lifecycleError}</p>
                    {stagedFile ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleSubmitInspection(stagedFile, 'upload')}
                      >
                        Retry Inspection
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                {pollingInspection && pollingInspection.status === 'completed' ? (
                  <div className="mt-4">
                    <DefectOverlay
                      imageUrl={pollingInspection.image_url}
                      heatmapUrl={pollingInspection.heatmap_url}
                      alt="Completed inspection result"
                      defects={pollingInspection.defects}
                      enableZoom
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 4 Mini KPI Cards */}
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                <p className="text-xs text-secondary">Passed Units</p>
                <p className="mt-1 font-display text-xl font-bold tabular-nums text-primary">
                  {counters.passed.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                <p className="text-xs text-secondary">Scratches Flagged</p>
                <p className="mt-1 font-display text-xl font-bold tabular-nums text-warning">
                  {counters.scratches.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                <p className="text-xs text-secondary">Cracks Flagged</p>
                <p className="mt-1 font-display text-xl font-bold tabular-nums text-error">
                  {counters.cracks.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                <p className="text-xs text-secondary">Dents Flagged</p>
                <p className="mt-1 font-display text-xl font-bold tabular-nums text-tertiary">
                  {counters.dents.toLocaleString()}
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* Right: Live Unit Stream */}
        <div className="xl:col-span-4">
          <Card className="flex h-full flex-col p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-inverse-surface">
                Live Unit Stream
              </h2>
              <span className="text-xs text-secondary">
                {usingDemo ? 'Demo stream' : 'Latest inspections'}
              </span>
            </div>

            {streamItems.length === 0 ? (
              <p className="py-10 text-center text-xs text-secondary">
                No inspected units available yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {streamItems.map((item) => {
                  const isSelected = selectedStreamItem?.inspection_id === item.inspection_id;
                  const defectSummary =
                    item.defects.length === 0
                      ? 'No anomalies detected'
                      : item.defects
                          .map((d) =>
                            d.source === 'anomaly_model' ? 'Unknown anomaly' : d.defect_type,
                          )
                          .join(' + ');

                  const scorePillClasses =
                    item.decision === 'PASS'
                      ? 'bg-secondary-container text-primary'
                      : item.decision === 'FAIL'
                        ? 'bg-error-container text-error'
                        : 'bg-warning-container text-warning';

                  return (
                    <button
                      key={item.inspection_id}
                      type="button"
                      onClick={() => setSelectedStreamId(item.inspection_id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                        isSelected
                          ? 'border-error/30 bg-error-container/25'
                          : 'border-outline-subtle bg-surface hover:bg-surface-container/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-semibold text-inverse-surface">
                          {item.serial_number ?? item.inspection_id.slice(0, 12)}
                        </p>
                        <p
                          className={`mt-0.5 truncate text-xs ${
                            item.decision === 'FAIL'
                              ? 'font-medium text-error'
                              : item.decision === 'MANUAL_REVIEW'
                                ? 'font-medium text-warning'
                                : 'text-secondary'
                          }`}
                        >
                          {defectSummary}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={`rounded-pill px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${scorePillClasses}`}
                        >
                          {item.quality_score !== null && item.quality_score !== undefined
                            ? `${item.quality_score} / 100`
                            : 'N/A'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {selectedStreamItem ? (
              <div className="mt-4 border-t border-outline-subtle pt-4">
                <div className="flex items-center justify-between gap-2">
                  <DecisionBadge decision={selectedStreamItem.decision} />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate(`/inspections/${selectedStreamItem.inspection_id}`)}
                  >
                    Inspect & Review Result
                  </Button>
                </div>
              </div>
            ) : null}
          </Card>
        </div>
      </div>

      <BatchFormModal
        open={batchModalOpen}
        products={products}
        defaultProductId={selectedProductId}
        isPending={createBatchMutation.isPending}
        onSubmit={handleCreateInlineBatch}
        onClose={() => setBatchModalOpen(false)}
      />
    </AppShell>
  );
}
