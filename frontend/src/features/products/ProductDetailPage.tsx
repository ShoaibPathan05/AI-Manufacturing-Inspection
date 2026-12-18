import {
  ArrowLeft,
  Camera,
  Edit3,
  Layers,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FileDropzone } from '@/components/inspection';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  Card,
  DecisionBadge,
  DemoDataBanner,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/components/ui';
import {
  useBatches,
  useDeleteReferenceImage,
  useInspections,
  useProductDetail,
  useUpdateProduct,
  useUploadReferenceImage,
} from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useToast } from '@/hooks/useToast';
import {
  SYNTHETIC_BATCHES,
  SYNTHETIC_INSPECTIONS,
  SYNTHETIC_PRODUCTS,
  SYNTHETIC_REFERENCE_IMAGES,
} from '@/lib/demo/syntheticData';
import type { ProductFormValues } from '@/lib/schemas/forms';
import { formatLocalTimestamp } from '@/lib/utils/format';
import type { ProductReferenceImage } from '@/types';
import { ProductFormModal } from './ProductFormModal';

const ANGLE_OPTIONS = [
  'Front Elevation',
  'Top Crimp Seal',
  'Shoulder & Neck Macro',
  'Conveyor Overhead',
];

export function ProductDetailPage() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { demoPreviewEnabled } = useDemoMode();

  const productQuery = useProductDetail(productId);
  const batchesQuery = useBatches({ page: 1, page_size: 20, product_id: productId });
  const inspectionsQuery = useInspections({ page: 1, page_size: 10, product_id: productId });

  const updateMutation = useUpdateProduct(productId ?? '');
  const uploadRefMutation = useUploadReferenceImage(productId ?? '');
  const deleteRefMutation = useDeleteReferenceImage(productId ?? '');

  const isBackendOffline = productQuery.isError;
  const usingDemo = isBackendOffline && demoPreviewEnabled;

  const product = useMemo(() => {
    if (productQuery.data?.data) return productQuery.data.data;
    if (usingDemo) {
      return SYNTHETIC_PRODUCTS.find((p) => p.product_id === productId) ?? null;
    }
    return null;
  }, [productQuery.data, usingDemo, productId]);

  const batches = useMemo(() => {
    if (batchesQuery.data?.data) return batchesQuery.data.data;
    if (batchesQuery.isError && demoPreviewEnabled) {
      return SYNTHETIC_BATCHES.filter((b) => b.product_id === productId);
    }
    return [];
  }, [batchesQuery.data, batchesQuery.isError, demoPreviewEnabled, productId]);

  const inspections = useMemo(() => {
    if (inspectionsQuery.data?.data) return inspectionsQuery.data.data;
    if (inspectionsQuery.isError && demoPreviewEnabled) {
      return SYNTHETIC_INSPECTIONS.filter((i) => i.product_id === productId);
    }
    return [];
  }, [inspectionsQuery.data, inspectionsQuery.isError, demoPreviewEnabled, productId]);

  const [editOpen, setEditOpen] = useState(false);
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [angleLabel, setAngleLabel] = useState(ANGLE_OPTIONS[0]);
  const [imageType, setImageType] = useState<'normal' | 'reference'>('normal');
  const [localPreviews, setLocalPreviews] = useState<ProductReferenceImage[]>([]);

  const referenceImages = useMemo(() => {
    const serverRefs = product?.reference_images;
    const demoRefs =
      usingDemo && productId ? SYNTHETIC_REFERENCE_IMAGES[productId] ?? [] : [];
    return [...(serverRefs ?? demoRefs), ...localPreviews];
  }, [product, usingDemo, productId, localPreviews]);

  const handleEditSave = async (values: ProductFormValues) => {
    if (!productId || isBackendOffline) {
      notify({
        variant: 'error',
        title: 'Backend unavailable',
        description: 'Connect the FastAPI backend to save product edits.',
      });
      return;
    }
    try {
      await updateMutation.mutateAsync({
        product_code: values.product_code,
        name: values.name,
        category: values.category,
        description: values.description || undefined,
        active: values.active,
      });
      setEditOpen(false);
      notify({ variant: 'success', title: 'Product profile updated' });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Failed to update product',
        description: err instanceof Error ? err.message : 'Request failed.',
      });
    }
  };

  const handleUploadReference = async () => {
    if (!stagedFile || !productId) return;
    if (isBackendOffline) {
      const localUrl = URL.createObjectURL(stagedFile);
      setLocalPreviews((prev) => [
        {
          reference_image_id: `local-${Date.now()}`,
          product_id: productId,
          image_url: localUrl,
          image_type: imageType,
          angle_label: `${angleLabel} (Unsaved Preview)`,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      setStagedFile(null);
      notify({
        variant: 'info',
        title: 'Backend offline — staged local preview only',
        description: 'Start FastAPI to upload reference images to persistent storage.',
      });
      return;
    }

    try {
      await uploadRefMutation.mutateAsync({
        file: stagedFile,
        image_type: imageType,
        angle_label: angleLabel,
      });
      setStagedFile(null);
      notify({ variant: 'success', title: 'Reference image uploaded' });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Reference upload failed',
        description: err instanceof Error ? err.message : 'Upload failed.',
      });
    }
  };

  const handleRemoveReference = async (img: ProductReferenceImage) => {
    if (img.reference_image_id.startsWith('local-')) {
      setLocalPreviews((prev) =>
        prev.filter((item) => item.reference_image_id !== img.reference_image_id),
      );
      return;
    }
    if (isBackendOffline) {
      notify({
        variant: 'info',
        title: 'Backend required',
        description: 'Synthetic demo images cannot be deleted while backend is offline.',
      });
      return;
    }
    try {
      await deleteRefMutation.mutateAsync(img.reference_image_id);
      notify({ variant: 'success', title: 'Reference image removed' });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Unable to remove reference image',
        description:
          err instanceof Error
            ? err.message
            : 'DELETE /api/v1/products/{id}/reference-images/{image_id} is not supported by backend.',
      });
    }
  };

  return (
    <AppShell
      title={product ? product.name : 'Product Detail'}
      breadcrumbs={[
        { label: 'Overview', to: '/dashboard' },
        { label: 'Products', to: '/products' },
        { label: product?.product_code ?? 'Detail' },
      ]}
      activeProductLabel={product ? `${product.name} · ${product.product_code}` : undefined}
    >
      <DemoDataBanner
        isBackendOffline={isBackendOffline}
        contextLabel="Product profile detail and reference images"
      />

      {productQuery.isLoading ? (
        <LoadingSkeleton lines={6} />
      ) : !product ? (
        <ErrorState
          title="Product profile not found"
          message={
            productQuery.error?.message ??
            'The requested product profile could not be loaded from the backend.'
          }
          onRetry={() => productQuery.refetch()}
        />
      ) : (
        <div className="space-y-6">
          <PageHeader
            title={`${product.name} (${product.product_code})`}
            description={product.description ?? 'No description provided for this product profile.'}
            actions={
              <>
                <Button variant="ghost" onClick={() => navigate('/products')}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back to Products</span>
                </Button>
                <Button variant="secondary" onClick={() => setEditOpen(true)}>
                  <Edit3 className="h-4 w-4" aria-hidden="true" />
                  <span>Edit Profile</span>
                </Button>
                <Link to={`/inspections/new?productId=${encodeURIComponent(product.product_id)}`}>
                  <Button variant="primary">
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Start Inspection</span>
                  </Button>
                </Link>
              </>
            }
          />

          {/* Metadata Strip */}
          <Card className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <p className="text-xs text-secondary">Product UUID</p>
              <p className="mt-1 truncate font-mono text-xs font-semibold text-inverse-surface">
                {product.product_id}
              </p>
            </div>
            <div>
              <p className="text-xs text-secondary">Category</p>
              <p className="mt-1 text-sm font-semibold text-inverse-surface">{product.category}</p>
            </div>
            <div>
              <p className="text-xs text-secondary">Active Status</p>
              <p className="mt-1 text-sm font-semibold text-primary">
                {product.active ? 'Active' : 'Inactive'}
              </p>
            </div>
            <div>
              <p className="text-xs text-secondary">Reference Baseline</p>
              <p className="mt-1 font-mono text-xs font-semibold capitalize text-inverse-surface">
                {product.reference_profile_status.replace('_', ' ')}
              </p>
            </div>
            <div>
              <p className="text-xs text-secondary">Last Updated</p>
              <p className="mt-1 text-xs text-inverse-surface">
                {formatLocalTimestamp(product.updated_at)}
              </p>
            </div>
          </Card>

          {/* Reference Images Upload & Gallery */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="space-y-4 p-5 lg:col-span-5">
              <h2 className="font-display text-base font-semibold text-inverse-surface">
                Add Reference Image
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="detail-ref-angle"
                    className="mb-1 block text-xs font-semibold text-inverse-surface"
                  >
                    Angle / View
                  </label>
                  <select
                    id="detail-ref-angle"
                    value={angleLabel}
                    onChange={(e) => setAngleLabel(e.target.value)}
                    className="h-9 w-full rounded-xl border border-outline/30 bg-surface-card px-2.5 text-xs text-inverse-surface"
                  >
                    {ANGLE_OPTIONS.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="detail-ref-type"
                    className="mb-1 block text-xs font-semibold text-inverse-surface"
                  >
                    Image Type
                  </label>
                  <select
                    id="detail-ref-type"
                    value={imageType}
                    onChange={(e) => setImageType(e.target.value as 'normal' | 'reference')}
                    className="h-9 w-full rounded-xl border border-outline/30 bg-surface-card px-2.5 text-xs text-inverse-surface"
                  >
                    <option value="normal">Normal</option>
                    <option value="reference">Reference</option>
                  </select>
                </div>
              </div>

              <FileDropzone file={stagedFile} onFileSelect={setStagedFile} />

              <div className="flex justify-end">
                <Button
                  variant="primary"
                  disabled={!stagedFile || uploadRefMutation.isPending}
                  onClick={handleUploadReference}
                >
                  <UploadCloud className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {uploadRefMutation.isPending ? 'Uploading...' : 'Upload Reference Image'}
                  </span>
                </Button>
              </div>
            </Card>

            <Card className="p-5 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Reference Images ({referenceImages.length})
                </h2>
                <Link to="/product-images" className="text-xs font-semibold text-primary hover:underline">
                  Open full baseline workspace →
                </Link>
              </div>

              {referenceImages.length === 0 ? (
                <EmptyState
                  title="No reference images yet"
                  description="Upload normal product images to build the reference baseline for this product."
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                  {referenceImages.map((img) => (
                    <div
                      key={img.reference_image_id}
                      className="rounded-xl border border-outline-subtle bg-surface p-2.5"
                    >
                      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-[#E7E5DE]">
                        <img
                          src={img.image_url}
                          alt={img.angle_label ?? 'Reference image'}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="mt-2 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-inverse-surface">
                            {img.angle_label ?? 'Reference'}
                          </p>
                          <p className="text-[11px] capitalize text-secondary">{img.image_type}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveReference(img)}
                          className="rounded p-1 text-error hover:bg-error-container/50"
                          aria-label={`Remove ${img.angle_label ?? 'reference image'}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Linked Batches & Inspections */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Associated Batches ({batches.length})
                </h2>
                <Link to="/batches" className="text-xs font-semibold text-primary hover:underline">
                  Manage Batches →
                </Link>
              </div>
              {batches.length === 0 ? (
                <p className="text-xs text-secondary">No batches linked to this product yet.</p>
              ) : (
                <div className="space-y-2">
                  {batches.map((b) => (
                    <Link
                      key={b.batch_id}
                      to={`/batches/${b.batch_id}`}
                      className="flex items-center justify-between rounded-xl border border-outline-subtle bg-surface px-3.5 py-2.5 hover:bg-surface-container/70"
                    >
                      <span className="flex items-center gap-2 font-mono text-xs font-semibold text-inverse-surface">
                        <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {b.batch_code}
                      </span>
                      <span className="rounded-pill bg-surface-container px-2.5 py-0.5 text-[11px] font-medium capitalize text-inverse-surface">
                        {b.status}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Recent Inspections ({inspections.length})
                </h2>
              </div>
              {inspections.length === 0 ? (
                <p className="text-xs text-secondary">No inspections recorded for this product.</p>
              ) : (
                <div className="space-y-2">
                  {inspections.map((insp) => (
                    <Link
                      key={insp.inspection_id}
                      to={`/inspections/${insp.inspection_id}`}
                      className="flex items-center justify-between rounded-xl border border-outline-subtle bg-surface px-3.5 py-2.5 hover:bg-surface-container/70"
                    >
                      <div>
                        <p className="font-mono text-xs font-semibold text-inverse-surface">
                          {insp.serial_number ?? insp.inspection_id.slice(0, 12)}
                        </p>
                        <p className="text-[11px] text-secondary">
                          {formatLocalTimestamp(insp.created_at)}
                        </p>
                      </div>
                      <DecisionBadge decision={insp.decision} />
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      <ProductFormModal
        open={editOpen}
        initialProduct={product}
        isPending={updateMutation.isPending}
        onSubmit={handleEditSave}
        onClose={() => setEditOpen(false)}
      />
    </AppShell>
  );
}
