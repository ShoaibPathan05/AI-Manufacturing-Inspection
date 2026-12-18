import {
  ArrowUpDown,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Eye,
  Images,
  LayoutGrid,
  List,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  DecisionBadge,
  DemoDataBanner,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingSkeleton,
  StatCard,
  type DataTableColumn,
} from '@/components/ui';
import { useAppPath } from '@/hooks/useAppPath';
import {
  useCreateProduct,
  useDashboardOverview,
  useDeleteProduct,
  useInspections,
  useProducts,
  useUpdateProduct,
} from '@/hooks/useApiQueries';
import { useAuth } from '@/hooks/useAuth';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useToast } from '@/hooks/useToast';
import { useWorkspaceFallback } from '@/hooks/useWorkspaceData';
import { archiveWorkspaceProduct } from '@/lib/workspace/workspaceStore';
import {
  computeReconciledTotals,
  reconcileProductsWithInspections,
  toLocalDateKey,
  type ProductReconciliationRow,
} from '@/lib/analytics/inspectionMetrics';
import { useScrollCardReveal } from '@/lib/animations/gsapMotion';
import type { ProductFormValues } from '@/lib/schemas/forms';
import { formatLocalTimestamp } from '@/lib/utils/format';
import type { Inspection, Product } from '@/types';
import { ProductFormModal } from './ProductFormModal';

type SortKey = 'updated_desc' | 'name_asc' | 'code_asc';
type ViewMode = 'table' | 'cards';
type UnitFilterTab = 'all' | 'verified' | 'defective' | 'review';

const PROFILE_STATUS_CLASSES: Record<Product['reference_profile_status'], string> = {
  ready: 'bg-secondary-container text-primary border-primary/20',
  building: 'bg-warning-container text-warning border-warning/20',
  not_ready: 'bg-surface-container text-secondary border-outline/20',
  failed: 'bg-error-container text-error border-error/20',
};

export function ProductsPage() {
  const navigate = useNavigate();
  const appPath = useAppPath();
  const { notify } = useToast();
  const { user, isDemoSession } = useAuth();
  const { demoPreviewEnabled } = useDemoMode();

  const scopeRef = useRef<HTMLDivElement>(null);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('updated_desc');
  const [viewMode, setViewMode] = useState<ViewMode>('table');

  // Filters for actual inspected products ledger
  const [unitTab, setUnitTab] = useState<UnitFilterTab>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [defectFilter, setDefectFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);
  const [workspaceVersion, setWorkspaceVersion] = useState(0);

  const productsQuery = useProducts({
    page,
    page_size: 50,
    search: search.trim() || undefined,
    active: statusFilter === 'all' ? undefined : statusFilter === 'active',
  });
  const inspectionsQuery = useInspections({ page: 1, page_size: 200 });
  const overviewQuery = useDashboardOverview();

  const createMutation = useCreateProduct();
  const updateMutation = useUpdateProduct(editingProduct?.product_id ?? '');
  const deleteMutation = useDeleteProduct();

  const isBackendOffline = productsQuery.isError || inspectionsQuery.isError;
  const fallback = useWorkspaceFallback(isBackendOffline, workspaceVersion);

  const rawProducts = useMemo(() => {
    void workspaceVersion;
    const list =
      productsQuery.data?.data ??
      (productsQuery.isError ? (fallback.workspace?.products ?? []) : []);
    return list.filter((p) => !p.archived_at);
  }, [productsQuery.data, productsQuery.isError, fallback.workspace, workspaceVersion]);

  const allInspections = useMemo<Inspection[]>(
    () =>
      inspectionsQuery.data?.data ??
      (inspectionsQuery.isError ? (fallback.workspace?.inspections ?? []) : []),
    [inspectionsQuery.data, inspectionsQuery.isError, fallback.workspace],
  );

  // Reconcile metric counts identically with Overview Dashboard
  const reconciledTotals = useMemo(
    () => computeReconciledTotals(allInspections),
    [allInspections],
  );
  const overviewTotalCount =
    overviewQuery.data?.data?.total_inspections ?? reconciledTotals.totalInspections;

  const productReconciliations = useMemo(
    () => reconcileProductsWithInspections(rawProducts, allInspections),
    [rawProducts, allInspections],
  );
  const productMetricsMap = useMemo(
    () => new Map(productReconciliations.map((r) => [r.product.product_id, r])),
    [productReconciliations],
  );

  useScrollCardReveal(scopeRef, '.gsap-product-section', [
    rawProducts.length,
    allInspections.length,
    viewMode,
  ]);

  const categories = useMemo(() => {
    const unique = new Set(rawProducts.map((p) => p.category).filter(Boolean));
    return Array.from(unique).sort();
  }, [rawProducts]);

  const defectCategories = useMemo(() => {
    const set = new Set<string>();
    for (const insp of allInspections) {
      for (const d of insp.defects) {
        if (d.defect_type) set.add(d.defect_type);
      }
    }
    return Array.from(set).sort();
  }, [allInspections]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rawProducts.filter((product) => {
      const matchesSearch =
        !q ||
        product.name.toLowerCase().includes(q) ||
        product.product_code.toLowerCase().includes(q) ||
        product.product_id.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q);
      const matchesCategory = categoryFilter === 'all' || product.category === categoryFilter;
      const matchesStatus =
        statusFilter === 'all' || (statusFilter === 'active' ? product.active : !product.active);
      return matchesSearch && matchesCategory && matchesStatus;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
      if (sortBy === 'code_asc') return a.product_code.localeCompare(b.product_code);
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
  }, [rawProducts, search, categoryFilter, statusFilter, sortBy]);

  // Inspected unit records (1 row per physical unit inspection, reconciling directly with Overview Total Inspections)
  const filteredInspectedUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allInspections.filter((insp) => {
      if (unitTab === 'verified' && insp.decision !== 'PASS') return false;
      if (unitTab === 'defective' && insp.decision !== 'FAIL') return false;
      if (unitTab === 'review' && insp.decision !== 'MANUAL_REVIEW') return false;

      const localDay = toLocalDateKey(insp.completed_at ?? insp.created_at);
      if (dateFrom && (!localDay || localDay < dateFrom)) return false;
      if (dateTo && (!localDay || localDay > dateTo)) return false;

      if (
        defectFilter &&
        !insp.defects.some((d) => d.defect_type.toLowerCase() === defectFilter.toLowerCase())
      ) {
        return false;
      }

      if (!q) return true;
      return (
        (insp.serial_number ?? '').toLowerCase().includes(q) ||
        (insp.product_code ?? '').toLowerCase().includes(q) ||
        (insp.product_name ?? '').toLowerCase().includes(q) ||
        insp.product_id.toLowerCase().includes(q) ||
        insp.inspection_id.toLowerCase().includes(q)
      );
    });
  }, [allInspections, unitTab, dateFrom, dateTo, defectFilter, search]);

  const handleSaveProduct = async (values: ProductFormValues) => {
    if (isBackendOffline) {
      notify({
        variant: 'error',
        title: 'Backend unavailable',
        description:
          'Connect the FastAPI backend to create or edit product profiles (POST/PATCH /api/v1/products).',
      });
      return;
    }

    try {
      if (editingProduct) {
        await updateMutation.mutateAsync({
          product_code: values.product_code,
          name: values.name,
          category: values.category,
          description: values.description || undefined,
          active: values.active,
        });
        notify({
          variant: 'success',
          title: 'Product updated',
          description: `Saved changes to ${values.name}.`,
        });
      } else {
        const created = await createMutation.mutateAsync({
          product_code: values.product_code,
          name: values.name,
          category: values.category,
          description: values.description || undefined,
          active: values.active,
        });
        notify({
          variant: 'success',
          title: 'Product created',
          description: `${created.data.name} (${created.data.product_code}) added.`,
        });
      }
      setModalOpen(false);
      setEditingProduct(null);
    } catch (err) {
      notify({
        variant: 'error',
        title: editingProduct ? 'Failed to update product' : 'Failed to create product',
        description: err instanceof Error ? err.message : 'Request failed.',
      });
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!deletingProduct) return;
    setIsArchiving(true);
    try {
      if (!isBackendOffline) {
        await deleteMutation.mutateAsync(deletingProduct.product_id);
      } else {
        archiveWorkspaceProduct(
          user?.user_id,
          isDemoSession || fallback.isDemo,
          deletingProduct.product_id,
        );
        setWorkspaceVersion((v) => v + 1);
      }
      notify({
        variant: 'success',
        title: 'Product archived',
        description: `${deletingProduct.name} (${deletingProduct.product_code}) removed from active inspection selectors; all historical inspection records remain preserved.`,
      });
      setDeletingProduct(null);
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Failed to archive product',
        description: err instanceof Error ? err.message : 'Request failed.',
      });
    } finally {
      setIsArchiving(false);
    }
  };

  const columns: DataTableColumn<Product>[] = [
    {
      key: 'name',
      header: 'Product Profile',
      render: (row) => (
        <div>
          <p className="font-semibold text-inverse-surface">{row.name}</p>
          <p className="font-mono text-[11px] text-secondary">
            {row.product_code} · {row.product_id.slice(0, 8)}
          </p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (row) => <span className="text-xs text-inverse-surface">{row.category}</span>,
    },
    {
      key: 'status',
      header: 'Baseline & Latest',
      render: (row) => {
        const rec: ProductReconciliationRow | undefined = productMetricsMap.get(row.product_id);
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-pill border px-2 py-0.5 font-mono text-[11px] capitalize ${
                PROFILE_STATUS_CLASSES[row.reference_profile_status]
              }`}
            >
              {row.reference_profile_status.replace('_', ' ')}
            </span>
            {rec?.latestDecision ? <DecisionBadge decision={rec.latestDecision} /> : null}
          </div>
        );
      },
    },
    {
      key: 'counts',
      header: 'Refs / Inspections / Latest Score',
      render: (row) => {
        const rec = productMetricsMap.get(row.product_id);
        const refCount = row.reference_image_count ?? row.reference_images?.length ?? 0;
        const inspCount = rec ? rec.inspectionCount : (row.inspection_count ?? 0);
        return (
          <div className="font-mono text-xs text-secondary">
            <span>{refCount} refs</span>
            <span className="mx-1.5 opacity-50">·</span>
            <span className="font-semibold text-inverse-surface">{inspCount} inspections</span>
            <span className="mx-1.5 opacity-50">·</span>
            <span>
              {rec?.latestScore !== null && rec?.latestScore !== undefined
                ? `${rec.latestScore}/100`
                : 'No score'}
            </span>
          </div>
        );
      },
    },
    {
      key: 'updated',
      header: 'Updated',
      render: (row) => (
        <span className="text-xs text-secondary">{formatLocalTimestamp(row.updated_at)}</span>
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
              setEditingProduct(row);
              setModalOpen(true);
            }}
            aria-label={`Edit ${row.name}`}
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              navigate(appPath(`/products/${row.product_id}`));
            }}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Detail</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-error hover:bg-error-container/60 hover:text-error"
            onClick={(e) => {
              e.stopPropagation();
              setDeletingProduct(row);
            }}
            aria-label={`Delete ${row.name}`}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete</span>
          </Button>
        </div>
      ),
    },
  ];

  const unitColumns: DataTableColumn<Inspection>[] = [
    {
      key: 'unit',
      header: 'Product / Unit ID',
      render: (row) => (
        <div className="flex items-center gap-3">
          {row.image_url ? (
            <img
              src={row.image_url}
              alt={row.serial_number ?? row.inspection_id}
              className="h-10 w-10 shrink-0 rounded-lg border border-outline-subtle object-cover"
            />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-outline-subtle bg-surface-container text-secondary">
              <Camera className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate font-mono text-xs font-semibold text-inverse-surface">
              {row.serial_number ?? row.product_code ?? row.inspection_id.slice(0, 12)}
            </p>
            <p className="truncate text-[11px] text-secondary">
              {row.product_name ?? row.product_code ?? 'Unclassified Unit'}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'date',
      header: 'Inspection Date',
      render: (row) => (
        <span className="text-xs text-secondary">
          {formatLocalTimestamp(row.completed_at ?? row.created_at)}
        </span>
      ),
    },
    {
      key: 'profileCount',
      header: 'Profile Units',
      render: (row) => {
        const rec =
          productMetricsMap.get(row.matched_product_id ?? '') ??
          productMetricsMap.get(row.product_id);
        return (
          <span className="font-mono text-xs text-secondary">
            {rec ? `${rec.inspectionCount} units` : '1 unit'}
          </span>
        );
      },
    },
    {
      key: 'score',
      header: 'Quality Score',
      render: (row) => (
        <span className="font-mono text-xs font-semibold tabular-nums text-inverse-surface">
          {row.quality_score !== null && row.quality_score !== undefined
            ? `${row.quality_score} / 100`
            : 'N/A'}
        </span>
      ),
    },
    {
      key: 'decision',
      header: 'Decision',
      render: (row) => <DecisionBadge decision={row.decision} />,
    },
    {
      key: 'defects',
      header: 'Defect Summary',
      render: (row) => (
        <span className="text-xs capitalize text-secondary">
          {row.defects.length === 0
            ? 'No defects detected'
            : row.defects.map((d) => d.defect_type).join(', ')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <span className="rounded-pill border border-outline-subtle bg-surface px-2.5 py-0.5 font-mono text-[11px] capitalize text-secondary">
          {row.review_state ?? row.status}
        </span>
      ),
    },
  ];

  return (
    <AppShell
      title="Products & Inspected Records"
      breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Products' }]}
    >
      <div ref={scopeRef} className="space-y-6">
        <PageHeader
          title="Production Products & Inspection Ledger"
          description="Unique product profiles paired directly with all inspected unit records — reconciled 1:1 with Overview Total Inspections."
          actions={
            <>
              <Link to={appPath('/product-images')}>
                <Button variant="secondary">
                  <Images className="h-4 w-4" aria-hidden="true" />
                  <span>Reference Gallery</span>
                </Button>
              </Link>
              <Button
                variant="primary"
                onClick={() => {
                  setEditingProduct(null);
                  setModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add Product</span>
              </Button>
            </>
          }
        />

        <DemoDataBanner
          isBackendOffline={isBackendOffline}
          contextLabel="Product profiles and reconciled inspection records"
        />

        {/* Overview-Reconciled Totals KPI Strip */}
        <div className="gsap-product-section grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Total Inspections (Overview Match)"
            value={overviewTotalCount.toLocaleString()}
            subtext={`${allInspections.length} unit records loaded · ${rawProducts.length} profiles`}
            icon={<ClipboardCheck className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <StatCard
            label="Verified Products (PASS)"
            value={reconciledTotals.passedCount.toLocaleString()}
            tone="primary"
            subtext="Met quality rules"
            icon={<CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <StatCard
            label="Defective Products (FAIL)"
            value={reconciledTotals.rejectedCount.toLocaleString()}
            tone="error"
            subtext={`${reconciledTotals.rejectionRate}% rejection rate`}
            icon={<ShieldAlert className="h-4 w-4 text-error" aria-hidden="true" />}
          />
          <StatCard
            label="Pending Review"
            value={reconciledTotals.pendingReviewCount.toLocaleString()}
            tone="warning"
            subtext="Requires human verification"
            icon={<Camera className="h-4 w-4 text-warning" aria-hidden="true" />}
          />
        </div>

        {/* Shared Search & Filter Controls */}
        <FilterBar className="justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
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
                placeholder="Search product name, SKU, unit ID, or inspection ID..."
                aria-label="Search products"
                className="h-9 w-full rounded-xl border border-outline/25 bg-surface pl-9 pr-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by defect category"
              value={defectFilter}
              onChange={(e) => setDefectFilter(e.target.value)}
              className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
            >
              <option value="">All Defects</option>
              {defectCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Inspection date from"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface focus:border-primary focus:outline-none"
            />

            <input
              type="date"
              aria-label="Inspection date to"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface focus:border-primary focus:outline-none"
            />

            <select
              aria-label="Filter by active status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
              className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>

            <div className="inline-flex items-center gap-1.5">
              <ArrowUpDown className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
              >
                <option value="updated_desc">Recently Updated</option>
                <option value="name_asc">Name (A–Z)</option>
                <option value="code_asc">Product Code (A–Z)</option>
              </select>
            </div>
          </div>

          <div className="inline-flex rounded-pill border border-outline-subtle bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 rounded-pill px-2.5 py-1 text-xs font-medium ${
                viewMode === 'table' ? 'bg-primary text-white' : 'text-secondary'
              }`}
              aria-label="Table view"
            >
              <List className="h-3.5 w-3.5" />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1 rounded-pill px-2.5 py-1 text-xs font-medium ${
                viewMode === 'cards' ? 'bg-primary text-white' : 'text-secondary'
              }`}
              aria-label="Card view"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Cards</span>
            </button>
          </div>
        </FilterBar>

        {/* SECTION 1: ALL INSPECTED PRODUCTS (PASS / FAIL / REVIEW) */}
        <div className="gsap-product-section space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-inverse-surface">
                Inspected Units ({filteredInspectedUnits.length})
              </h2>
              <p className="text-xs text-secondary">
                Individual physical product inspections reconciling with Overview Total Inspections.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Products' },
                  { id: 'verified', label: 'Verified Products' },
                  { id: 'defective', label: 'Defective Products' },
                  { id: 'review', label: 'Pending Review' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setUnitTab(tab.id)}
                  className={`rounded-pill px-3 py-1 text-xs font-semibold transition-colors ${
                    unitTab === tab.id
                      ? 'bg-primary text-white shadow-card'
                      : 'border border-outline-subtle bg-surface-card text-secondary hover:bg-surface-container'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <DataTable
            columns={unitColumns}
            rows={filteredInspectedUnits}
            rowKey={(row) => row.inspection_id}
            onRowClick={(row) =>
              navigate(appPath(`/inspections/${encodeURIComponent(row.inspection_id)}`))
            }
            emptyTitle="No inspected units match your filters"
            emptyDescription="Run Continuous Inspection or adjust filters to inspect product unit results."
          />
        </div>

        {/* SECTION 2: UNIQUE PRODUCT PROFILES CATALOGUE */}
        <div className="gsap-product-section space-y-3">
          <div>
            <h2 className="font-display text-base font-semibold text-inverse-surface">
              Product Profiles Catalogue ({filteredProducts.length})
            </h2>
            <p className="text-xs text-secondary">
              Each SKU profile appears once here alongside its reference image count and aggregated inspection total.
            </p>
          </div>

          {productsQuery.isLoading ? (
            <LoadingSkeleton lines={5} />
          ) : isBackendOffline && !demoPreviewEnabled ? (
            <ErrorState
              title="Unable to load products"
              message={productsQuery.error?.message ?? 'Backend API is unavailable.'}
              requestId={
                productsQuery.error && 'requestId' in productsQuery.error
                  ? String(productsQuery.error.requestId ?? '')
                  : undefined
              }
              onRetry={() => productsQuery.refetch()}
            />
          ) : viewMode === 'table' ? (
            <DataTable
              columns={columns}
              rows={filteredProducts}
              rowKey={(row) => row.product_id}
              pagination={productsQuery.data?.meta?.pagination}
              onPageChange={setPage}
              onRowClick={(row) => navigate(appPath(`/products/${row.product_id}`))}
              emptyTitle="No matching product profiles"
              emptyDescription="Create a new product profile or adjust your search and filters."
            />
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              title="No matching product profiles"
              description="Create a new product profile or adjust your search and filters."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredProducts.map((product) => {
                const rec = productMetricsMap.get(product.product_id);
                const refCount = product.reference_image_count ?? product.reference_images?.length ?? 0;
                const inspCount = rec ? rec.inspectionCount : (product.inspection_count ?? 0);
                return (
                  <Card key={product.product_id} className="flex flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono text-xs font-semibold text-primary">
                            {product.product_code}
                          </span>
                          <h3 className="mt-0.5 font-display text-base font-bold text-inverse-surface">
                            {product.name}
                          </h3>
                        </div>
                        <span
                          className={`rounded-pill border px-2 py-0.5 text-[11px] font-semibold ${
                            product.active
                              ? 'border-primary/20 bg-secondary-container text-primary'
                              : 'border-outline/25 bg-surface-container text-secondary'
                          }`}
                        >
                          {product.active ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-secondary">{product.category}</p>
                      {product.description ? (
                        <p className="mt-2 line-clamp-2 text-xs text-inverse-surface/80">
                          {product.description}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-4 border-t border-outline-subtle pt-3">
                      <div className="flex items-center justify-between font-mono text-[11px] text-secondary">
                        <span>Refs: {refCount}</span>
                        <span>Inspections: {inspCount}</span>
                        <span>
                          {rec?.latestScore !== null && rec?.latestScore !== undefined
                            ? `${rec.latestScore}/100`
                            : 'No score'}
                        </span>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingProduct(product);
                              setModalOpen(true);
                            }}
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-error hover:bg-error-container/60 hover:text-error"
                            onClick={() => setDeletingProduct(product)}
                            aria-label={`Delete ${product.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </Button>
                        </div>
                        <Link to={appPath(`/products/${product.product_id}`)}>
                          <Button variant="secondary" size="sm">
                            View Detail →
                          </Button>
                        </Link>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        <ProductFormModal
          open={modalOpen}
          initialProduct={editingProduct}
          isPending={createMutation.isPending || updateMutation.isPending}
          onSubmit={handleSaveProduct}
          onClose={() => {
            setModalOpen(false);
            setEditingProduct(null);
          }}
        />

        <ConfirmDialog
          open={Boolean(deletingProduct)}
          title="Archive / Delete Product Profile?"
          description="This archives the product profile from active catalog and live inspection selection while safely preserving all past inspection records and reports."
          confirmLabel="Confirm Archive"
          destructive
          isPending={isArchiving || deleteMutation.isPending}
          onConfirm={() => void handleConfirmDeleteProduct()}
          onCancel={() => setDeletingProduct(null)}
        >
          {deletingProduct ? (
            <div className="space-y-2 rounded-xl border border-outline-subtle bg-surface px-3.5 py-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-secondary">Product Name:</span>
                <span className="font-semibold text-inverse-surface">{deletingProduct.name}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-secondary">Product ID / SKU:</span>
                <span className="font-mono font-semibold text-inverse-surface">
                  {deletingProduct.product_code} ({deletingProduct.product_id.slice(0, 8)})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-secondary">Associated Inspections:</span>
                <span className="font-mono font-semibold text-primary">
                  {productMetricsMap.get(deletingProduct.product_id)?.inspectionCount ??
                    deletingProduct.inspection_count ??
                    0}{' '}
                  records preserved
                </span>
              </div>
            </div>
          ) : null}
        </ConfirmDialog>
      </div>
    </AppShell>
  );
}
