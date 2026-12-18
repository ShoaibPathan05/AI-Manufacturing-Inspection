import {
  Camera,
  Check,
  ImagePlus,
  Info,
  Loader2,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AppShell } from '@/components/layout';
import { Button, Card, DemoDataBanner, EmptyState } from '@/components/ui';
import { useAppPath } from '@/hooks/useAppPath';
import {
  useProductDetail,
  useProducts,
  useUpdateProduct,
  useUploadReferenceImage,
} from '@/hooks/useApiQueries';
import { useAuth } from '@/hooks/useAuth';
import { useResolvedReferenceImages } from '@/hooks/useReferenceImages';
import { useToast } from '@/hooks/useToast';
import { useWorkspaceFallback } from '@/hooks/useWorkspaceData';
import { useScrollCardReveal } from '@/lib/animations/gsapMotion';
import { productsApi } from '@/lib/api';
import {
  REFERENCE_VIEW_ANGLES,
  type ReferenceViewAngle,
} from '@/lib/inspection/referenceAngles';
import { deleteReferenceBlob, saveReferenceBlob } from '@/lib/storage/referenceImageStore';
import { formatLocalTimestamp } from '@/lib/utils/format';
import {
  addWorkspaceReferenceImage,
  removeWorkspaceReferenceImage,
  updateWorkspaceReferenceImageAngle,
} from '@/lib/workspace/workspaceStore';
import type { ProductReferenceImage } from '@/types';

const DEFAULT_TARGETS = [
  'Surface Scratches (≥ 0.3mm)',
  'Hairline Cracks & Fractures',
  'Crimp & Cap Dents',
  'Overall Quality Score Grading',
];

const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_BATCH_COUNT = 20;

interface StagedReferenceItem {
  id: string;
  file: File;
  previewUrl: string;
  angle: ReferenceViewAngle | string;
  customAngle: string;
  imageType: 'normal' | 'reference' | 'closeup';
}

export function ProductImagesPage() {
  const { productId: routeProductId } = useParams();
  const appPath = useAppPath();
  const { notify } = useToast();
  const { user, isDemoSession } = useAuth();

  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const [workspaceVersion, setWorkspaceVersion] = useState(0);
  const isBackendOffline = productsQuery.isError;
  const fallback = useWorkspaceFallback(isBackendOffline, workspaceVersion);
  const usingDemo = fallback.isDemo;
  const scopeRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const products = useMemo(() => {
    void workspaceVersion;
    const raw =
      productsQuery.data?.data ??
      (isBackendOffline ? (fallback.workspace?.products ?? []) : []);
    return raw.filter((p) => !p.archived_at && p.active);
  }, [productsQuery.data, isBackendOffline, fallback.workspace, workspaceVersion]);

  const [selectedProductId, setSelectedProductId] = useState(routeProductId ?? '');

  useEffect(() => {
    if (routeProductId) {
      setSelectedProductId(routeProductId);
    } else if (!selectedProductId && products.length > 0) {
      setSelectedProductId(products[0].product_id);
    }
  }, [routeProductId, products, selectedProductId]);

  const activeProduct =
    products.find((p) => p.product_id === selectedProductId) ?? products[0] ?? null;

  const productDetailQuery = useProductDetail(
    !isBackendOffline ? activeProduct?.product_id : undefined,
  );
  const uploadMutation = useUploadReferenceImage(activeProduct?.product_id ?? '');
  const updateProductMutation = useUpdateProduct(activeProduct?.product_id ?? '');

  const galleryImages = useResolvedReferenceImages({
    product: activeProduct,
    serverImages: productDetailQuery.data?.data.reference_images,
    usingDemo,
  });

  useScrollCardReveal(scopeRef, '.gsap-ref-card', [activeProduct?.product_id, galleryImages.length]);

  const [stagedItems, setStagedItems] = useState<StagedReferenceItem[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [isUploadingBatch, setIsUploadingBatch] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [replacingRefId, setReplacingRefId] = useState<string | null>(null);

  const [selectedTargets, setSelectedTargets] = useState<string[]>(DEFAULT_TARGETS);

  useEffect(() => {
    const productTargets = activeProduct?.inspection_criteria?.targets;
    if (Array.isArray(productTargets)) {
      setSelectedTargets(productTargets.map(String));
    } else {
      setSelectedTargets(DEFAULT_TARGETS);
    }
  }, [activeProduct]);

  useEffect(() => {
    return () => {
      for (const item of stagedItems) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, [stagedItems]);

  const addFilesToStage = (fileList: FileList | File[]) => {
    setStageError(null);
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const valid: StagedReferenceItem[] = [];
    const skipped: string[] = [];

    for (const file of incoming) {
      if (stagedItems.length + valid.length >= MAX_BATCH_COUNT) {
        skipped.push(`${file.name} (batch limit ${MAX_BATCH_COUNT} reached)`);
        continue;
      }
      if (!ACCEPTED_TYPES.has(file.type)) {
        skipped.push(`${file.name} (unsupported type; use JPG/PNG/WEBP)`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        skipped.push(`${file.name} (exceeds 10 MB limit)`);
        continue;
      }

      // Guess helpful initial angle from filename or rotate across standard 6 angles
      const lower = file.name.toLowerCase();
      const idx = stagedItems.length + valid.length;
      const defaultAngle: ReferenceViewAngle = lower.includes('back')
        ? 'Back View'
        : lower.includes('left')
          ? 'Left Side'
          : lower.includes('right')
            ? 'Right Side'
            : lower.includes('top')
              ? 'Top View'
              : lower.includes('bottom')
                ? 'Bottom View'
                : lower.includes('close') || lower.includes('macro')
                  ? 'Close-Up'
                  : REFERENCE_VIEW_ANGLES[idx % 6];

      valid.push({
        id: `stg-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        angle: defaultAngle,
        customAngle: '',
        imageType: defaultAngle === 'Close-Up' ? 'closeup' : 'normal',
      });
    }

    if (skipped.length > 0) {
      setStageError(`Skipped: ${skipped.join('; ')}`);
    }

    if (valid.length > 0) {
      setStagedItems((prev) => [...prev, ...valid]);
    }
  };

  const handleUploadAll = async () => {
    if (!activeProduct || stagedItems.length === 0) return;

    setIsUploadingBatch(true);
    setUploadProgress({ done: 0, total: stagedItems.length });
    let uploadedCount = 0;

    try {
      for (let idx = 0; idx < stagedItems.length; idx += 1) {
        const item = stagedItems[idx];
        const resolvedAngle =
          item.angle === 'Custom Angle'
            ? item.customAngle.trim() || 'Custom Angle'
            : item.angle;

        if (!isBackendOffline) {
          await uploadMutation.mutateAsync({
            file: item.file,
            image_type: item.imageType === 'closeup' ? 'reference' : item.imageType,
            angle_label: resolvedAngle,
          });
        } else {
          // Store actual binary in IndexedDB and lightweight storage URI metadata in workspace
          const refId = `ref-${Date.now()}-${idx}-${Math.random().toString(16).slice(2, 6)}`;
          const storageUri = await saveReferenceBlob(refId, item.file);
          const meta: ProductReferenceImage = {
            reference_image_id: refId,
            product_id: activeProduct.product_id,
            image_url: storageUri,
            storage_uri: storageUri,
            image_type: item.imageType,
            angle_label: resolvedAngle,
            file_name: item.file.name,
            file_size_bytes: item.file.size,
            status: 'local',
            created_at: new Date().toISOString(),
          };
          addWorkspaceReferenceImage(
            user?.user_id,
            isDemoSession || usingDemo,
            activeProduct.product_id,
            meta,
          );
        }

        uploadedCount += 1;
        setUploadProgress({ done: idx + 1, total: stagedItems.length });
      }

      for (const item of stagedItems) {
        URL.revokeObjectURL(item.previewUrl);
      }
      setStagedItems([]);
      setWorkspaceVersion((v) => v + 1);

      notify({
        variant: 'success',
        title: `Saved ${uploadedCount} reference ${uploadedCount === 1 ? 'image' : 'images'}`,
        description: isBackendOffline
          ? `Stored multi-angle reference images locally in IndexedDB for ${activeProduct.name}.`
          : `Uploaded multi-angle references to server storage for ${activeProduct.name}.`,
      });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Reference upload failed',
        description: err instanceof Error ? err.message : 'Upload interrupted.',
      });
    } finally {
      setIsUploadingBatch(false);
      setUploadProgress(null);
    }
  };

  const handleDeleteReference = async (img: ProductReferenceImage) => {
    if (!activeProduct) return;

    if (!isBackendOffline && !img.reference_image_id.startsWith('ref-')) {
      try {
        await productsApi.deleteReferenceImage(activeProduct.product_id, img.reference_image_id);
        void productDetailQuery.refetch();
      } catch (err) {
        notify({
          variant: 'error',
          title: 'Failed to delete reference image',
          description: err instanceof Error ? err.message : 'Server deletion failed.',
        });
        return;
      }
    } else {
      await deleteReferenceBlob(img.storage_uri ?? img.image_url);
      removeWorkspaceReferenceImage(
        user?.user_id,
        isDemoSession || usingDemo,
        activeProduct.product_id,
        img.reference_image_id,
      );
      setWorkspaceVersion((v) => v + 1);
    }

    notify({
      variant: 'info',
      title: 'Reference image removed',
      description: `Removed ${img.angle_label ?? 'view'} from ${activeProduct.product_code}.`,
    });
  };

  const handleReplaceFileSelected = async (file: File | undefined) => {
    if (!file || !replacingRefId || !activeProduct) return;
    if (!ACCEPTED_TYPES.has(file.type) || file.size > MAX_FILE_BYTES) {
      notify({
        variant: 'error',
        title: 'Invalid replacement file',
        description: 'Use JPG, PNG, or WEBP under 10 MB.',
      });
      setReplacingRefId(null);
      return;
    }

    const existing = galleryImages.find((g) => g.reference_image_id === replacingRefId);
    if (isBackendOffline) {
      const storageUri = await saveReferenceBlob(replacingRefId, file);
      updateWorkspaceReferenceImageAngle(
        user?.user_id,
        isDemoSession || usingDemo,
        activeProduct.product_id,
        replacingRefId,
        existing?.angle_label ?? 'Front View',
        {
          image_url: storageUri,
          storage_uri: storageUri,
          file_name: file.name,
          file_size_bytes: file.size,
          created_at: new Date().toISOString(),
        },
      );
      setWorkspaceVersion((v) => v + 1);
      notify({ variant: 'success', title: 'Reference image replaced' });
    } else {
      try {
        await uploadMutation.mutateAsync({
          file,
          image_type: existing?.image_type === 'closeup' ? 'reference' : (existing?.image_type ?? 'normal'),
          angle_label: existing?.angle_label ?? 'Front View',
        });
        if (!replacingRefId.startsWith('ref-')) {
          await productsApi.deleteReferenceImage(activeProduct.product_id, replacingRefId);
        }
        void productDetailQuery.refetch();
        notify({ variant: 'success', title: 'Reference image replaced on server' });
      } catch (err) {
        notify({
          variant: 'error',
          title: 'Failed to replace image',
          description: err instanceof Error ? err.message : 'Server error.',
        });
      }
    }
    setReplacingRefId(null);
  };

  const toggleTarget = async (target: string) => {
    const next = selectedTargets.includes(target)
      ? selectedTargets.filter((item) => item !== target)
      : [...selectedTargets, target];
    setSelectedTargets(next);

    if (!activeProduct || isBackendOffline) return;

    try {
      await updateProductMutation.mutateAsync({
        inspection_criteria: {
          ...(activeProduct.inspection_criteria ?? {}),
          targets: next,
        },
      });
      notify({
        variant: 'success',
        title: 'Inspection targets updated',
        description: `Saved target profile for ${activeProduct.product_code}.`,
      });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Failed to update targets',
        description: err instanceof Error ? err.message : 'Request failed.',
      });
    }
  };

  // Group persisted reference images cleanly by viewing angle
  const groupedByAngle = useMemo(() => {
    const map = new Map<string, ProductReferenceImage[]>();
    for (const img of galleryImages) {
      const key = img.angle_label?.trim() || 'Additional Reference';
      const list = map.get(key) ?? [];
      list.push(img);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [galleryImages]);

  return (
    <AppShell
      title="Multi-Angle Product Reference Images"
      breadcrumbs={[
        { label: 'Overview', to: '/dashboard' },
        { label: 'Product Images' },
      ]}
      activeProductLabel={
        activeProduct ? `${activeProduct.name} · ${activeProduct.product_code}` : 'No product selected'
      }
    >
      <div ref={scopeRef}>
        <DemoDataBanner
          isBackendOffline={isBackendOffline}
          contextLabel="Multi-angle product reference baseline system"
        />

        {!activeProduct ? (
          <EmptyState
            title="No product profiles available"
            description="Create a product profile under Production Management -> Products first, or enter Demo Mode to explore multi-angle reference templates."
          />
        ) : (
          <div className="space-y-6">
            {/* Baseline Summary & Product Selector */}
            <Card className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-display text-lg font-bold text-inverse-surface">
                    Reference Library — {activeProduct.name}
                  </h2>
                  <span className="rounded-pill border border-primary/20 bg-secondary-container px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                    {galleryImages.length}{' '}
                    {galleryImages.length === 1 ? 'Reference Image' : 'Reference Images'}
                  </span>
                  <span className="rounded-pill bg-surface-container px-2.5 py-0.5 font-mono text-[11px] capitalize text-secondary">
                    ID: {activeProduct.product_code}
                  </span>
                </div>
                <p className="text-xs text-secondary">
                  Upload defect-free reference photographs across Front, Back, Left, Right, Top,
                  Bottom, and Close-Up views. Reference baselines train surface comparison and angle
                  matching — they are kept strictly separate from live inspection captures.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Select product profile"
                  value={activeProduct.product_id}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="h-10 rounded-xl border border-outline/30 bg-surface-card px-3 text-xs font-semibold text-inverse-surface focus:border-primary focus:outline-none"
                >
                  {products.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.name} ({p.product_code})
                    </option>
                  ))}
                </select>

                <Link to={appPath(`/inspections/continuous?productId=${activeProduct.product_id}`)}>
                  <Button variant="secondary" size="md">
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Inspect in Live Station</span>
                  </Button>
                </Link>
              </div>
            </Card>

            {/* Multi-Image Upload + Inspection Criteria */}
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="space-y-4 p-5 lg:col-span-8">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-inverse-surface">
                      Upload Multi-Angle Reference Photos
                    </h3>
                    <p className="text-xs text-secondary">
                      Drag and drop multiple images, assign a camera viewing angle to each, and
                      upload in one batch (JPG, PNG, WEBP · max 10 MB each).
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-secondary">
                    <Info className="h-3.5 w-3.5" aria-hidden="true" />
                    {isBackendOffline ? 'IndexedDB Binary Storage' : 'Server Storage'}
                  </span>
                </div>

                {/* Multi-File Dropzone */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    addFilesToStage(e.dataTransfer.files);
                  }}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-7 text-center transition-colors ${
                    dragOver
                      ? 'border-primary bg-secondary-container/50'
                      : 'border-outline/35 bg-surface hover:border-primary/50 hover:bg-surface-container/50'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="hidden"
                    aria-label="Upload multiple product reference images"
                    onChange={(e) => {
                      if (e.target.files) addFilesToStage(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <ImagePlus className="h-7 w-7 text-primary" aria-hidden="true" />
                  <p className="mt-2 text-sm font-semibold text-inverse-surface">
                    Drop multi-angle reference images here or browse files
                  </p>
                  <p className="mt-0.5 text-xs text-secondary">
                    Select Front, Back, Left, Right, Top, Bottom, Close-Up, or Custom views
                  </p>
                </div>

                {stageError ? (
                  <p className="rounded-xl border border-warning/25 bg-warning-container/60 px-3 py-2 text-xs text-warning">
                    {stageError}
                  </p>
                ) : null}

                {/* Per-Image Angle Assignment Staging List */}
                {stagedItems.length > 0 ? (
                  <div className="space-y-3 rounded-xl border border-outline-subtle bg-surface p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">
                        {stagedItems.length} Staged Reference{' '}
                        {stagedItems.length === 1 ? 'Image' : 'Images'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setStagedItems([])}
                        className="text-xs font-medium text-error hover:underline"
                      >
                        Clear All
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      {stagedItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex gap-3 rounded-xl border border-outline-subtle bg-surface-card p-2.5"
                        >
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            className="h-20 w-20 shrink-0 rounded-lg border border-outline-subtle object-cover"
                          />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-start justify-between gap-1">
                              <p className="truncate text-xs font-semibold text-inverse-surface">
                                {item.file.name}
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setStagedItems((prev) => prev.filter((s) => s.id !== item.id))
                                }
                                aria-label={`Remove staged ${item.file.name}`}
                                className="rounded p-0.5 text-secondary hover:bg-error-container hover:text-error"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-1.5">
                              <select
                                aria-label={`Angle for ${item.file.name}`}
                                value={item.angle}
                                onChange={(e) =>
                                  setStagedItems((prev) =>
                                    prev.map((s) =>
                                      s.id === item.id ? { ...s, angle: e.target.value } : s,
                                    ),
                                  )
                                }
                                className="h-7 rounded-lg border border-outline/25 bg-surface px-1.5 text-[11px] text-inverse-surface focus:border-primary focus:outline-none"
                              >
                                {REFERENCE_VIEW_ANGLES.map((angle) => (
                                  <option key={angle} value={angle}>
                                    {angle}
                                  </option>
                                ))}
                              </select>

                              <select
                                aria-label={`Type for ${item.file.name}`}
                                value={item.imageType}
                                onChange={(e) =>
                                  setStagedItems((prev) =>
                                    prev.map((s) =>
                                      s.id === item.id
                                        ? {
                                            ...s,
                                            imageType: e.target.value as
                                              | 'normal'
                                              | 'reference'
                                              | 'closeup',
                                          }
                                        : s,
                                    ),
                                  )
                                }
                                className="h-7 rounded-lg border border-outline/25 bg-surface px-1.5 text-[11px] text-inverse-surface focus:border-primary focus:outline-none"
                              >
                                <option value="normal">Normal View</option>
                                <option value="reference">Calibration Ref</option>
                                <option value="closeup">Close-Up</option>
                              </select>
                            </div>

                            {item.angle === 'Custom Angle' ? (
                              <input
                                type="text"
                                placeholder="e.g. 45° Crimp Rim"
                                value={item.customAngle}
                                onChange={(e) =>
                                  setStagedItems((prev) =>
                                    prev.map((s) =>
                                      s.id === item.id
                                        ? { ...s, customAngle: e.target.value }
                                        : s,
                                    ),
                                  )
                                }
                                className="h-7 w-full rounded-lg border border-outline/25 bg-surface px-2 text-[11px] text-inverse-surface focus:border-primary focus:outline-none"
                              />
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>

                    {isUploadingBatch && uploadProgress ? (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-medium text-primary">
                          <span>Uploading multi-angle batch...</span>
                          <span className="font-mono">
                            {uploadProgress.done}/{uploadProgress.total}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container">
                          <div
                            className="h-full bg-primary transition-all duration-150"
                            style={{
                              width: `${Math.round((uploadProgress.done / uploadProgress.total) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ) : null}

                    <div className="flex justify-end">
                      <Button
                        variant="primary"
                        disabled={isUploadingBatch}
                        onClick={() => void handleUploadAll()}
                      >
                        {isUploadingBatch ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <UploadCloud className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>
                          {isUploadingBatch
                            ? 'Uploading...'
                            : `Upload ${stagedItems.length} Reference ${
                                stagedItems.length === 1 ? 'Image' : 'Images'
                              }`}
                        </span>
                      </Button>
                    </div>
                  </div>
                ) : null}
              </Card>

              {/* Inspection Targets Checklist */}
              <Card className="p-5 lg:col-span-4">
                <h3 className="font-display text-base font-semibold text-inverse-surface">
                  AI Inspection Targets
                </h3>
                <p className="mt-1 text-xs text-secondary">
                  Defect classes evaluated against {activeProduct.product_code} references.
                </p>

                <div className="mt-4 space-y-2.5">
                  {DEFAULT_TARGETS.map((target) => {
                    const checked = selectedTargets.includes(target);
                    return (
                      <button
                        key={target}
                        type="button"
                        onClick={() => toggleTarget(target)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left text-xs transition-colors sm:text-sm ${
                          checked
                            ? 'border-primary/25 bg-surface-container/60 text-inverse-surface'
                            : 'border-outline-subtle bg-surface-card text-secondary'
                        }`}
                      >
                        <span className="font-medium">{target}</span>
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded ${
                            checked
                              ? 'bg-primary text-white'
                              : 'border border-outline/40 bg-surface-card'
                          }`}
                        >
                          {checked ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Card>
            </div>

            {/* Hidden Input for Replacing Individual Reference Image */}
            <input
              ref={replaceInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                void handleReplaceFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {/* Saved Multi-Angle Reference Gallery Grouped by Viewing Angle */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-inverse-surface">
                  Active Reference Angles ({galleryImages.length})
                </h3>
                <span className="text-xs text-secondary">
                  Grouped by product viewing angle — used for angle-matched live inspection
                </span>
              </div>

              {galleryImages.length === 0 ? (
                <EmptyState
                  title="No reference images uploaded"
                  description="Upload defect-free product photos across Front, Back, Left, Right, Top, and Bottom angles above."
                />
              ) : (
                <div className="space-y-5">
                  {groupedByAngle.map(([angleName, items]) => (
                    <div key={angleName} className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <span className="rounded-pill bg-secondary-container px-3 py-0.5 font-mono text-xs font-semibold text-primary">
                          {angleName}
                        </span>
                        <span className="text-xs text-secondary">
                          {items.length} {items.length === 1 ? 'image' : 'images'}
                        </span>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {items.map((img) => (
                          <Card key={img.reference_image_id} className="gsap-ref-card overflow-hidden p-3">
                            <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-[#E7E5DE]">
                              <img
                                src={img.image_url}
                                alt={`${activeProduct.name} — ${img.angle_label ?? 'Reference'}`}
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                            <div className="mt-3 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-inverse-surface">
                                    {img.angle_label ?? 'Reference View'}
                                  </p>
                                  <p className="mt-0.5 font-mono text-[11px] capitalize text-primary">
                                    {img.image_type} · {img.status ?? 'active'}
                                  </p>
                                </div>
                                <span className="font-mono text-[10px] text-secondary">
                                  {formatLocalTimestamp(img.created_at).split(',')[0]}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-1.5 border-t border-outline-subtle pt-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplacingRefId(img.reference_image_id);
                                    replaceInputRef.current?.click();
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-secondary hover:bg-surface-container hover:text-primary"
                                >
                                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                                  <span>Replace</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => void handleDeleteReference(img)}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-error hover:bg-error-container/50"
                                  aria-label={`Delete ${img.angle_label ?? 'reference'}`}
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </div>
                          </Card>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
