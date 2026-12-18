import { Camera, ExternalLink, RotateCcw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  DataTable,
  DecisionBadge,
  DemoDataBanner,
  ErrorState,
  FilterBar,
  LoadingSkeleton,
  type DataTableColumn,
} from '@/components/ui';
import { useBatches, useInspections, useProducts } from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import {
  SYNTHETIC_BATCHES,
  SYNTHETIC_INSPECTIONS,
  SYNTHETIC_PRODUCTS,
} from '@/lib/demo/syntheticData';
import { formatLocalTimestamp } from '@/lib/utils/format';
import type { Decision, Inspection, ReviewState } from '@/types';

const REVIEW_STATE_CLASSES: Record<string, string> = {
  pending: 'bg-warning-container text-warning border-warning/20',
  confirmed: 'bg-secondary-container text-primary border-primary/20',
  rejected: 'bg-error-container text-error border-error/20',
  corrected: 'bg-secondary-container text-primary border-primary/20',
};

export function QualityControlPage() {
  const navigate = useNavigate();
  const { demoPreviewEnabled } = useDemoMode();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [productId, setProductId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [decision, setDecision] = useState<Decision | ''>('');
  const [reviewState, setReviewState] = useState<ReviewState | ''>('');
  const [defectType, setDefectType] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const batchesQuery = useBatches({ page: 1, page_size: 50 });
  const inspectionsQuery = useInspections({
    page,
    page_size: 20,
    search: search.trim() || undefined,
    product_id: productId || undefined,
    batch_id: batchId || undefined,
    decision: decision || undefined,
    review_state: reviewState || undefined,
    defect_type: defectType.trim() || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
  });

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

  const rawInspections = useMemo(
    () => inspectionsQuery.data?.data ?? (usingDemo ? SYNTHETIC_INSPECTIONS : []),
    [inspectionsQuery.data, usingDemo],
  );

  const filteredInspections = useMemo(() => {
    if (!usingDemo) return rawInspections;
    const q = search.trim().toLowerCase();
    return rawInspections.filter((item) => {
      const matchesSearch =
        !q ||
        (item.serial_number ?? '').toLowerCase().includes(q) ||
        item.inspection_id.toLowerCase().includes(q) ||
        (item.product_name ?? '').toLowerCase().includes(q) ||
        (item.batch_code ?? '').toLowerCase().includes(q);
      const matchesProduct = !productId || item.product_id === productId;
      const matchesBatch = !batchId || item.batch_id === batchId;
      const matchesDecision = !decision || item.decision === decision;
      const matchesReview = !reviewState || (item.review_state ?? 'pending') === reviewState;
      const matchesDefect =
        !defectType.trim() ||
        item.defects.some((d) =>
          d.defect_type.toLowerCase().includes(defectType.trim().toLowerCase()),
        );
      return (
        matchesSearch &&
        matchesProduct &&
        matchesBatch &&
        matchesDecision &&
        matchesReview &&
        matchesDefect
      );
    });
  }, [
    usingDemo,
    rawInspections,
    search,
    productId,
    batchId,
    decision,
    reviewState,
    defectType,
  ]);

  const resetFilters = () => {
    setPage(1);
    setSearch('');
    setProductId('');
    setBatchId('');
    setDecision('');
    setReviewState('');
    setDefectType('');
    setDateFrom('');
    setDateTo('');
  };

  const columns: DataTableColumn<Inspection>[] = [
    {
      key: 'unit',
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
      key: 'product',
      header: 'Product & Batch',
      render: (row) => (
        <div>
          <p className="text-xs font-semibold text-inverse-surface">
            {row.product_name ?? row.product_code ?? row.product_id.slice(0, 8)}
          </p>
          <p className="font-mono text-[11px] text-secondary">
            {row.batch_code ?? (row.batch_id ? row.batch_id.slice(0, 8) : 'No batch')}
          </p>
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
        <span className="font-mono text-xs font-semibold tabular-nums text-inverse-surface">
          {row.quality_score !== null && row.quality_score !== undefined
            ? `${row.quality_score} / 100`
            : 'Not available'}
        </span>
      ),
    },
    {
      key: 'defects',
      header: 'Defects',
      render: (row) => (
        <span className="text-xs text-inverse-surface">
          {row.defects.length === 0
            ? 'None'
            : row.defects
                .map((d) => (d.source === 'anomaly_model' ? 'Unknown anomaly' : d.defect_type))
                .join(', ')}
        </span>
      ),
    },
    {
      key: 'review_state',
      header: 'Review State',
      render: (row) => {
        const state = row.review_state ?? 'pending';
        return (
          <span
            className={`inline-flex rounded-pill border px-2.5 py-0.5 font-mono text-[11px] font-semibold capitalize ${
              REVIEW_STATE_CLASSES[state] ?? 'border-outline/20 bg-surface-container text-secondary'
            }`}
          >
            {state}
          </span>
        );
      },
    },
    {
      key: 'timestamp',
      header: 'Inspected',
      render: (row) => (
        <span className="text-xs text-secondary">{formatLocalTimestamp(row.created_at)}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Review',
      className: 'text-right',
      render: (row) => (
        <Button
          variant="secondary"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/inspections/${row.inspection_id}`);
          }}
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Inspect & Review</span>
        </Button>
      ),
    },
  ];

  return (
    <AppShell
      title="Quality Control"
      breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Quality Control' }]}
    >
      <PageHeader
        title="Inspection History & Human Review"
        description="Search and filter inspection records by verdict, defect type, product, batch, date, and review status."
        actions={
          <Link to="/inspections/new">
            <Button variant="primary">
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>New Inspection</span>
            </Button>
          </Link>
        }
      />

      <DemoDataBanner
        isBackendOffline={isBackendOffline}
        contextLabel="Inspection history & review queue"
      />

      <FilterBar className="mb-5">
        <div className="relative min-w-[210px] flex-1">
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
            placeholder="Search serial, inspection ID, product..."
            aria-label="Search inspection history"
            className="h-9 w-full rounded-xl border border-outline/25 bg-surface pl-9 pr-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by product"
          value={productId}
          onChange={(e) => {
            setProductId(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        >
          <option value="">All Products</option>
          {products.map((p) => (
            <option key={p.product_id} value={p.product_id}>
              {p.name} ({p.product_code})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by batch"
          value={batchId}
          onChange={(e) => {
            setBatchId(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        >
          <option value="">All Batches</option>
          {batches.map((b) => (
            <option key={b.batch_id} value={b.batch_id}>
              {b.batch_code}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by decision"
          value={decision}
          onChange={(e) => {
            setDecision(e.target.value as Decision | '');
            setPage(1);
          }}
          className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        >
          <option value="">All Decisions</option>
          <option value="PASS">PASS</option>
          <option value="MANUAL_REVIEW">MANUAL_REVIEW</option>
          <option value="FAIL">FAIL</option>
        </select>

        <select
          aria-label="Filter by review state"
          value={reviewState}
          onChange={(e) => {
            setReviewState(e.target.value as ReviewState | '');
            setPage(1);
          }}
          className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        >
          <option value="">All Review States</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="corrected">Corrected</option>
          <option value="rejected">Rejected</option>
        </select>

        <input
          type="text"
          value={defectType}
          onChange={(e) => {
            setDefectType(e.target.value);
            setPage(1);
          }}
          placeholder="Defect type..."
          aria-label="Filter by defect type"
          className="h-9 w-32 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        />

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            setPage(1);
          }}
          aria-label="From date"
          className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        />

        <input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value);
            setPage(1);
          }}
          aria-label="To date"
          className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        />

        <Button variant="ghost" size="sm" onClick={resetFilters}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset</span>
        </Button>
      </FilterBar>

      {inspectionsQuery.isLoading ? (
        <LoadingSkeleton lines={6} />
      ) : isBackendOffline && !demoPreviewEnabled ? (
        <ErrorState
          title="Unable to load inspection history"
          message={inspectionsQuery.error?.message ?? 'Backend API is unavailable.'}
          onRetry={() => inspectionsQuery.refetch()}
        />
      ) : (
        <DataTable
          columns={columns}
          rows={filteredInspections}
          rowKey={(row) => row.inspection_id}
          pagination={inspectionsQuery.data?.meta?.pagination}
          onPageChange={setPage}
          onRowClick={(row) => navigate(`/inspections/${row.inspection_id}`)}
          emptyTitle="No inspections match these filters"
          emptyDescription="Adjust filters or submit a new product inspection."
        />
      )}
    </AppShell>
  );
}
