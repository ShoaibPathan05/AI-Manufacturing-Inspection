import { Edit3, Eye, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  DataTable,
  DemoDataBanner,
  ErrorState,
  FilterBar,
  LoadingSkeleton,
  type DataTableColumn,
} from '@/components/ui';
import {
  useBatches,
  useCreateBatch,
  useProducts,
  useUpdateBatch,
} from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useToast } from '@/hooks/useToast';
import { SYNTHETIC_BATCHES, SYNTHETIC_PRODUCTS } from '@/lib/demo/syntheticData';
import type { BatchFormValues } from '@/lib/schemas/forms';
import { formatLocalTimestamp } from '@/lib/utils/format';
import type { Batch } from '@/types';
import { BatchFormModal } from './BatchFormModal';

const BATCH_STATUS_CLASSES: Record<string, string> = {
  active: 'bg-secondary-container text-primary border-primary/20',
  planned: 'bg-surface-container text-secondary border-outline/20',
  paused: 'bg-warning-container text-warning border-warning/20',
  completed: 'bg-primary/10 text-primary border-primary/15',
};

export function BatchesPage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { demoPreviewEnabled } = useDemoMode();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [productFilter, setProductFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null);

  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const batchesQuery = useBatches({
    page,
    page_size: 20,
    product_id: productFilter === 'all' ? undefined : productFilter,
    status: statusFilter === 'all' ? undefined : statusFilter,
    search: search.trim() || undefined,
  });

  const createBatchMutation = useCreateBatch();
  const updateBatchMutation = useUpdateBatch(editingBatch?.batch_id ?? '');

  const isBackendOffline = batchesQuery.isError;
  const usingDemo = isBackendOffline && demoPreviewEnabled;

  const products = useMemo(
    () =>
      productsQuery.data?.data ??
      (productsQuery.isError && demoPreviewEnabled ? SYNTHETIC_PRODUCTS : []),
    [productsQuery.data, productsQuery.isError, demoPreviewEnabled],
  );

  const rawBatches = useMemo(
    () => batchesQuery.data?.data ?? (usingDemo ? SYNTHETIC_BATCHES : []),
    [batchesQuery.data, usingDemo],
  );

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rawBatches.filter((batch) => {
      const matchesSearch =
        !q ||
        batch.batch_code.toLowerCase().includes(q) ||
        batch.batch_id.toLowerCase().includes(q) ||
        (batch.product_name ?? '').toLowerCase().includes(q) ||
        (batch.product_code ?? '').toLowerCase().includes(q);
      const matchesProduct = productFilter === 'all' || batch.product_id === productFilter;
      const matchesStatus = statusFilter === 'all' || batch.status === statusFilter;
      return matchesSearch && matchesProduct && matchesStatus;
    });
  }, [rawBatches, search, productFilter, statusFilter]);

  const handleSaveBatch = async (values: BatchFormValues) => {
    if (isBackendOffline) {
      notify({
        variant: 'error',
        title: 'Backend unavailable',
        description: 'Start the FastAPI backend to create or update production batches.',
      });
      return;
    }

    const payload = {
      product_id: values.product_id,
      batch_code: values.batch_code,
      production_line_id: values.production_line_id || undefined,
      planned_quantity:
        typeof values.planned_quantity === 'number' ? values.planned_quantity : undefined,
      status: values.status,
      started_at: values.started_at ? new Date(values.started_at).toISOString() : undefined,
    };

    try {
      if (editingBatch) {
        await updateBatchMutation.mutateAsync(payload);
        notify({
          variant: 'success',
          title: 'Batch updated',
          description: `Saved changes to ${values.batch_code}.`,
        });
      } else {
        const created = await createBatchMutation.mutateAsync(payload);
        notify({
          variant: 'success',
          title: 'Batch created',
          description: `Batch ${created.data.batch_code} is ready for inspections.`,
        });
      }
      setModalOpen(false);
      setEditingBatch(null);
    } catch (err) {
      notify({
        variant: 'error',
        title: editingBatch ? 'Failed to update batch' : 'Failed to create batch',
        description: err instanceof Error ? err.message : 'Request failed.',
      });
    }
  };

  const columns: DataTableColumn<Batch>[] = [
    {
      key: 'batch_code',
      header: 'Batch ID / Code',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-inverse-surface">{row.batch_code}</p>
          <p className="font-mono text-[11px] text-secondary">{row.batch_id.slice(0, 8)}</p>
        </div>
      ),
    },
    {
      key: 'product',
      header: 'Product Profile',
      render: (row) => {
        const matchedProduct = products.find((p) => p.product_id === row.product_id);
        return (
          <div>
            <p className="text-xs font-semibold text-inverse-surface">
              {row.product_name ?? matchedProduct?.name ?? 'Product Profile'}
            </p>
            <p className="font-mono text-[11px] text-secondary">
              {row.product_code ?? matchedProduct?.product_code ?? row.product_id.slice(0, 8)}
            </p>
          </div>
        );
      },
    },
    {
      key: 'started_at',
      header: 'Production Date',
      render: (row) => (
        <span className="text-xs text-secondary">
          {formatLocalTimestamp(row.started_at ?? row.created_at)}
        </span>
      ),
    },
    {
      key: 'quantity',
      header: 'Planned Qty',
      render: (row) => (
        <span className="font-mono text-xs text-inverse-surface">
          {row.planned_quantity !== null && row.planned_quantity !== undefined
            ? row.planned_quantity.toLocaleString()
            : 'Not available'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <span
          className={`inline-flex rounded-pill border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
            BATCH_STATUS_CLASSES[row.status] ?? 'border-outline/20 bg-surface-container text-secondary'
          }`}
        >
          {row.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      className: 'text-right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              setEditingBatch(row);
              setModalOpen(true);
            }}
            aria-label={`Edit ${row.batch_code}`}
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/batches/${row.batch_id}`);
            }}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Detail</span>
          </Button>
        </div>
      ),
    },
  ];

  return (
    <AppShell
      title="Batch Management"
      breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Batches' }]}
    >
      <PageHeader
        title="Production Batches"
        description="Track production lots linked to product profiles and launch batch-scoped inspections."
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setEditingBatch(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create Batch</span>
          </Button>
        }
      />

      <DemoDataBanner isBackendOffline={isBackendOffline} contextLabel="Production batches list" />

      <FilterBar className="mb-5">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search batch code, UUID, or product..."
            aria-label="Search batches"
            className="h-9 w-full rounded-xl border border-outline/25 bg-surface pl-9 pr-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter batches by product"
          value={productFilter}
          onChange={(e) => {
            setProductFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        >
          <option value="all">All Products</option>
          {products.map((p) => (
            <option key={p.product_id} value={p.product_id}>
              {p.name} ({p.product_code})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter batches by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="planned">Planned</option>
          <option value="paused">Paused</option>
          <option value="completed">Completed</option>
        </select>
      </FilterBar>

      {batchesQuery.isLoading ? (
        <LoadingSkeleton lines={5} />
      ) : isBackendOffline && !demoPreviewEnabled ? (
        <ErrorState
          title="Unable to load batches"
          message={batchesQuery.error?.message ?? 'Backend API unavailable.'}
          onRetry={() => batchesQuery.refetch()}
        />
      ) : (
        <DataTable
          columns={columns}
          rows={filteredBatches}
          rowKey={(row) => row.batch_id}
          pagination={batchesQuery.data?.meta?.pagination}
          onPageChange={setPage}
          onRowClick={(row) => navigate(`/batches/${row.batch_id}`)}
          emptyTitle="No matching batches"
          emptyDescription="Create a batch or adjust your search and status filters."
        />
      )}

      <BatchFormModal
        open={modalOpen}
        products={products}
        initialBatch={editingBatch}
        isPending={createBatchMutation.isPending || updateBatchMutation.isPending}
        onSubmit={handleSaveBatch}
        onClose={() => {
          setModalOpen(false);
          setEditingBatch(null);
        }}
      />
    </AppShell>
  );
}
