import { ArrowLeft, Camera, Edit3 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  Card,
  DataTable,
  DecisionBadge,
  DemoDataBanner,
  ErrorState,
  LoadingSkeleton,
  type DataTableColumn,
} from '@/components/ui';
import {
  useBatchDetail,
  useBatches,
  useInspections,
  useProducts,
  useUpdateBatch,
} from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useToast } from '@/hooks/useToast';
import {
  SYNTHETIC_BATCHES,
  SYNTHETIC_INSPECTIONS,
  SYNTHETIC_PRODUCTS,
} from '@/lib/demo/syntheticData';
import type { BatchFormValues } from '@/lib/schemas/forms';
import { formatLocalTimestamp } from '@/lib/utils/format';
import type { Inspection } from '@/types';
import { BatchFormModal } from './BatchFormModal';

export function BatchDetailPage() {
  const { batchId } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { demoPreviewEnabled } = useDemoMode();

  const batchDetailQuery = useBatchDetail(batchId);
  const batchesListQuery = useBatches({ page: 1, page_size: 50 });
  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const inspectionsQuery = useInspections({ page: 1, page_size: 50, batch_id: batchId });
  const updateBatchMutation = useUpdateBatch(batchId ?? '');

  const [editOpen, setEditOpen] = useState(false);

  const isBackendOffline = batchDetailQuery.isError && batchesListQuery.isError;
  const usingDemo = isBackendOffline && demoPreviewEnabled;

  const products = useMemo(
    () =>
      productsQuery.data?.data ??
      (productsQuery.isError && demoPreviewEnabled ? SYNTHETIC_PRODUCTS : []),
    [productsQuery.data, productsQuery.isError, demoPreviewEnabled],
  );

  const batch = useMemo(() => {
    if (batchDetailQuery.data?.data) return batchDetailQuery.data.data;
    const fromList = batchesListQuery.data?.data.find((b) => b.batch_id === batchId);
    if (fromList) return fromList;
    if (usingDemo) {
      return SYNTHETIC_BATCHES.find((b) => b.batch_id === batchId) ?? null;
    }
    return null;
  }, [batchDetailQuery.data, batchesListQuery.data, usingDemo, batchId]);

  const inspections = useMemo(() => {
    if (inspectionsQuery.data?.data) return inspectionsQuery.data.data;
    if (inspectionsQuery.isError && demoPreviewEnabled) {
      return SYNTHETIC_INSPECTIONS.filter((i) => i.batch_id === batchId);
    }
    return [];
  }, [inspectionsQuery.data, inspectionsQuery.isError, demoPreviewEnabled, batchId]);

  const handleSaveBatch = async (values: BatchFormValues) => {
    if (isBackendOffline) {
      notify({
        variant: 'error',
        title: 'Backend unavailable',
        description: 'Connect FastAPI to persist batch updates.',
      });
      return;
    }
    try {
      await updateBatchMutation.mutateAsync({
        product_id: values.product_id,
        batch_code: values.batch_code,
        production_line_id: values.production_line_id || undefined,
        planned_quantity:
          typeof values.planned_quantity === 'number' ? values.planned_quantity : undefined,
        status: values.status,
        started_at: values.started_at ? new Date(values.started_at).toISOString() : undefined,
      });
      setEditOpen(false);
      notify({ variant: 'success', title: 'Batch updated' });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Failed to update batch',
        description: err instanceof Error ? err.message : 'Request failed.',
      });
    }
  };

  const inspectionColumns: DataTableColumn<Inspection>[] = [
    {
      key: 'serial',
      header: 'Unit / Inspection ID',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-inverse-surface">
            {row.serial_number ?? row.inspection_id.slice(0, 12)}
          </p>
          <p className="font-mono text-[11px] text-secondary">{row.inspection_id.slice(0, 8)}</p>
        </div>
      ),
    },
    {
      key: 'decision',
      header: 'Decision',
      render: (row) => <DecisionBadge decision={row.decision} />,
    },
    {
      key: 'score',
      header: 'Quality Score',
      render: (row) => (
        <span className="font-mono text-xs font-semibold tabular-nums">
          {row.quality_score !== null && row.quality_score !== undefined
            ? `${row.quality_score} / 100`
            : 'Not available'}
        </span>
      ),
    },
    {
      key: 'defects',
      header: 'Defects',
      render: (row) => <span className="font-mono text-xs">{row.defects.length}</span>,
    },
    {
      key: 'created_at',
      header: 'Timestamp',
      render: (row) => (
        <span className="text-xs text-secondary">{formatLocalTimestamp(row.created_at)}</span>
      ),
    },
  ];

  return (
    <AppShell
      title={batch ? `Batch ${batch.batch_code}` : 'Batch Detail'}
      breadcrumbs={[
        { label: 'Overview', to: '/dashboard' },
        { label: 'Batches', to: '/batches' },
        { label: batch?.batch_code ?? 'Detail' },
      ]}
    >
      <DemoDataBanner
        isBackendOffline={isBackendOffline}
        contextLabel="Batch detail and associated inspections"
      />

      {batchDetailQuery.isLoading && batchesListQuery.isLoading ? (
        <LoadingSkeleton lines={5} />
      ) : !batch ? (
        <ErrorState
          title="Batch not found"
          message={batchDetailQuery.error?.message ?? 'Requested batch could not be found.'}
          onRetry={() => batchDetailQuery.refetch()}
        />
      ) : (
        <div className="space-y-6">
          <PageHeader
            title={batch.batch_code}
            description={`Production lot for ${
              batch.product_name ??
              products.find((p) => p.product_id === batch.product_id)?.name ??
              batch.product_id
            }`}
            actions={
              <>
                <Button variant="ghost" onClick={() => navigate('/batches')}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back to Batches</span>
                </Button>
                <Button variant="secondary" onClick={() => setEditOpen(true)}>
                  <Edit3 className="h-4 w-4" aria-hidden="true" />
                  <span>Edit Batch</span>
                </Button>
                <Link
                  to={`/inspections/new?productId=${encodeURIComponent(
                    batch.product_id,
                  )}&batchId=${encodeURIComponent(batch.batch_id)}`}
                >
                  <Button variant="primary">
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Inspect Unit in Batch</span>
                  </Button>
                </Link>
              </>
            }
          />

          <Card className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <p className="text-xs text-secondary">Batch UUID</p>
              <p className="mt-1 truncate font-mono text-xs font-semibold text-inverse-surface">
                {batch.batch_id}
              </p>
            </div>
            <div>
              <p className="text-xs text-secondary">Linked Product</p>
              <Link
                to={`/products/${batch.product_id}`}
                className="mt-1 block text-xs font-semibold text-primary hover:underline"
              >
                {batch.product_name ??
                  products.find((p) => p.product_id === batch.product_id)?.name ??
                  batch.product_code ??
                  batch.product_id}
              </Link>
            </div>
            <div>
              <p className="text-xs text-secondary">Production Line</p>
              <p className="mt-1 font-mono text-xs font-semibold text-inverse-surface">
                {batch.production_line_id ?? 'Not assigned'}
              </p>
            </div>
            <div>
              <p className="text-xs text-secondary">Planned Quantity</p>
              <p className="mt-1 font-mono text-xs font-semibold text-inverse-surface">
                {batch.planned_quantity !== null && batch.planned_quantity !== undefined
                  ? batch.planned_quantity.toLocaleString()
                  : 'Not available'}
              </p>
            </div>
            <div>
              <p className="text-xs text-secondary">Status / Started</p>
              <p className="mt-1 text-xs font-semibold capitalize text-inverse-surface">
                {batch.status} · {formatLocalTimestamp(batch.started_at ?? batch.created_at)}
              </p>
            </div>
          </Card>

          <div className="space-y-3">
            <h2 className="font-display text-base font-semibold text-inverse-surface">
              Associated Inspections ({inspections.length})
            </h2>
            <DataTable
              columns={inspectionColumns}
              rows={inspections}
              rowKey={(row) => row.inspection_id}
              onRowClick={(row) => navigate(`/inspections/${row.inspection_id}`)}
              emptyTitle="No inspections in this batch yet"
              emptyDescription="Click 'Inspect Unit in Batch' above to submit the first product image for this batch."
            />
          </div>
        </div>
      )}

      <BatchFormModal
        open={editOpen}
        products={products}
        initialBatch={batch}
        isPending={updateBatchMutation.isPending}
        onSubmit={handleSaveBatch}
        onClose={() => setEditOpen(false)}
      />
    </AppShell>
  );
}
