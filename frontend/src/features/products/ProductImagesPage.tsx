import { Check, Info, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { FileDropzone } from '@/components/inspection';
import { AppShell } from '@/components/layout';
import { Button, Card, DemoDataBanner, EmptyState } from '@/components/ui';
import {
  useProductDetail,
  useProducts,
  useUpdateProduct,
  useUploadReferenceImage,
} from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useToast } from '@/hooks/useToast';
import {
  SYNTHETIC_PRODUCTS,
  SYNTHETIC_REFERENCE_IMAGES,
} from '@/lib/demo/syntheticData';
import type { ProductReferenceImage } from '@/types';

const DEFAULT_TARGETS = [
  'Surface Scratches (≥ 0.3mm)',
  'Hairline Cracks & Fractures',
  'Crimp & Cap Dents',
  'Overall Quality Score Grading',
];

const ANGLE_OPTIONS = [
  'Front Elevation',
  'Top Crimp Seal',
  'Shoulder & Neck Macro',
  'Conveyor Overhead',
];

export function ProductImagesPage() {
  const { productId: routeProductId } = useParams();
  const { notify } = useToast();
  const { demoPreviewEnabled } = useDemoMode();

  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const isBackendOffline = productsQuery.isError;

  const products = useMemo(
    () =>
      productsQuery.data?.data ??
      (isBackendOffline && demoPreviewEnabled ? SYNTHETIC_PRODUCTS : []),
    [productsQuery.data, isBackendOffline, demoPreviewEnabled],
  );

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

  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [angleLabel, setAngleLabel] = useState(ANGLE_OPTIONS[0]);
  const [imageType, setImageType] = useState<'normal' | 'reference'>('normal');
  const [selectedTargets, setSelectedTargets] = useState<string[]>(DEFAULT_TARGETS);
  const [localPreviewGallery, setLocalPreviewGallery] = useState<ProductReferenceImage[]>([]);

  useEffect(() => {
    const productTargets = activeProduct?.inspection_criteria?.targets;
    if (Array.isArray(productTargets)) {
      setSelectedTargets(productTargets.map(String));
    } else {
      setSelectedTargets(DEFAULT_TARGETS);
    }
  }, [activeProduct]);

  const serverImages = productDetailQuery.data?.data.reference_images ?? activeProduct?.reference_images;

  const galleryImages = useMemo(() => {
    const demoImages =
      isBackendOffline && demoPreviewEnabled && activeProduct
        ? SYNTHETIC_REFERENCE_IMAGES[activeProduct.product_id] ?? []
        : [];
    return [...(serverImages ?? demoImages), ...localPreviewGallery];
  }, [serverImages, isBackendOffline, demoPreviewEnabled, activeProduct, localPreviewGallery]);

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

  const handleUploadReference = async () => {
    if (!stagedFile || !activeProduct) return;

    if (isBackendOffline) {
      notify({
        variant: 'info',
        title: 'Backend offline — preview staged locally',
        description:
          'Added image to local preview gallery only. Start FastAPI backend to persist reference images.',
      });
      const localUrl = URL.createObjectURL(stagedFile);
      setLocalPreviewGallery((prev) => [
        {
          reference_image_id: `local-${Date.now()}`,
          product_id: activeProduct.product_id,
          image_url: localUrl,
          image_type: imageType,
          angle_label: `${angleLabel} (Unsaved Preview)`,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      setStagedFile(null);
      return;
    }

    try {
      await uploadMutation.mutateAsync({
        file: stagedFile,
        image_type: imageType,
        angle_label: angleLabel,
      });
      setStagedFile(null);
      notify({
        variant: 'success',
        title: 'Reference image uploaded',
        description: `Uploaded ${angleLabel} for ${activeProduct.product_code}.`,
      });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Reference upload failed',
        description: err instanceof Error ? err.message : 'Upload failed.',
      });
    }
  };

  return (
    <AppShell
      title="Add Product Reference Images"
      breadcrumbs={[
        { label: 'Overview', to: '/dashboard' },
        { label: 'Product Images' },
      ]}
      activeProductLabel={
        activeProduct ? `${activeProduct.name} · ${activeProduct.product_code}` : 'No product selected'
      }
    >
      <DemoDataBanner
        isBackendOffline={isBackendOffline}
        contextLabel="Product profile & reference baseline gallery"
      />

      {!activeProduct ? (
        <EmptyState
          title="No product profiles available"
          description="Create a product type profile or enable Demo Preview to inspect reference image management."
        />
      ) : (
        <div className="space-y-6">
          {/* Baseline Banner Card */}
          <Card className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-lg font-bold text-inverse-surface">
                  AI Reference Baseline — {activeProduct.name}
                </h2>
                <span className="rounded-pill bg-secondary-container px-2.5 py-0.5 font-mono text-[11px] font-semibold capitalize text-primary">
                  Profile: {activeProduct.reference_profile_status.replace('_', ' ')}
                </span>
              </div>
              <p className="text-xs text-secondary">
                Upload clean normal/reference photos from each angle. Note: reference image upload
                prepares the product baseline; PatchCore memory-bank building is managed by the
                backend pipeline.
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

              <Button
                variant="primary"
                disabled={!stagedFile || uploadMutation.isPending}
                onClick={handleUploadReference}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>
                  {uploadMutation.isPending ? 'Uploading...' : 'Update AI Scan Baseline'}
                </span>
              </Button>
            </div>
          </Card>

          {/* Upload Zone + AI Inspection Targets */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="space-y-4 p-5 lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-inverse-surface">
                  Upload New Product Images
                </h3>
                <span className="inline-flex items-center gap-1 text-xs text-secondary">
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                  Product-type profile
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ref-angle"
                    className="mb-1 block text-xs font-semibold text-inverse-surface"
                  >
                    Camera Angle / View
                  </label>
                  <select
                    id="ref-angle"
                    value={angleLabel}
                    onChange={(e) => setAngleLabel(e.target.value)}
                    className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                  >
                    {ANGLE_OPTIONS.map((angle) => (
                      <option key={angle} value={angle}>
                        {angle}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ref-type"
                    className="mb-1 block text-xs font-semibold text-inverse-surface"
                  >
                    Reference Category
                  </label>
                  <select
                    id="ref-type"
                    value={imageType}
                    onChange={(e) => setImageType(e.target.value as 'normal' | 'reference')}
                    className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                  >
                    <option value="normal">Normal (Defect-Free)</option>
                    <option value="reference">Reference (Calibration / Angle)</option>
                  </select>
                </div>
              </div>

              <FileDropzone file={stagedFile} onFileSelect={setStagedFile} />

              <div className="flex justify-end">
                <Button
                  variant="primary"
                  disabled={!stagedFile || uploadMutation.isPending}
                  onClick={handleUploadReference}
                >
                  <UploadCloud className="h-4 w-4" aria-hidden="true" />
                  <span>{uploadMutation.isPending ? 'Uploading...' : 'Upload Reference Image'}</span>
                </Button>
              </div>
            </Card>

            <Card className="p-5 lg:col-span-5">
              <h3 className="font-display text-base font-semibold text-inverse-surface">
                AI Inspection Targets
              </h3>
              <p className="mt-1 text-xs text-secondary">
                Select defect classes configured for {activeProduct.product_code}.
              </p>

              <div className="mt-4 space-y-2.5">
                {DEFAULT_TARGETS.map((target) => {
                  const checked = selectedTargets.includes(target);
                  return (
                    <button
                      key={target}
                      type="button"
                      onClick={() => toggleTarget(target)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition-colors ${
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

          {/* Active Reference Angles Gallery */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-inverse-surface">
                Active Reference Angles ({galleryImages.length})
              </h3>
              <span className="text-xs text-secondary">
                Used as product-type reference baseline
              </span>
            </div>

            {galleryImages.length === 0 ? (
              <EmptyState
                title="No reference images uploaded"
                description="Upload defect-free normal product images above to establish this profile's baseline."
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {galleryImages.map((img) => {
                  const isLocalOnly = img.reference_image_id.startsWith('local-');
                  return (
                    <Card key={img.reference_image_id} className="overflow-hidden p-3">
                      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-[#E7E5DE]">
                        <img
                          src={img.image_url}
                          alt={img.angle_label ?? 'Product reference angle'}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="mt-3 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-inverse-surface">
                            {img.angle_label ?? 'Reference View'}
                          </p>
                          <p className="mt-0.5 text-xs capitalize text-primary">
                            {img.image_type} baseline
                          </p>
                        </div>
                        {isLocalOnly ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLocalPreviewGallery((prev) =>
                                prev.filter(
                                  (item) => item.reference_image_id !== img.reference_image_id,
                                ),
                              )
                            }
                            className="rounded-lg p-1.5 text-error hover:bg-error-container/50"
                            aria-label="Remove local preview"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
