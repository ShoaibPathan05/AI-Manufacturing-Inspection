import {
  ArrowUpDown,
  Edit3,
  Eye,
  Images,
  LayoutGrid,
  List,
  Plus,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  Card,
  DataTable,
  DemoDataBanner,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingSkeleton,
  type DataTableColumn,
} from '@/components/ui';
import { useCreateProduct, useProducts, useUpdateProduct } from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useToast } from '@/hooks/useToast';
import { SYNTHETIC_PRODUCTS } from '@/lib/demo/syntheticData';
import type { ProductFormValues } from '@/lib/schemas/forms';
import { formatLocalTimestamp } from '@/lib/utils/format';
import type { Product } from '@/types';
import { ProductFormModal } from './ProductFormModal';

type SortKey = 'updated_desc' | 'name_asc' | 'code_asc';
type ViewMode = 'table' | 'cards';

const PROFILE_STATUS_CLASSES: Record<Product['reference_profile_status'], string> = {
  ready: 'bg-secondary-container text-primary border-primary/20',
  building: 'bg-warning-container text-warning border-warning/20',
  not_ready: 'bg-surface-container text-secondary border-outline/20',
  failed: 'bg-error-container text-error border-error/20',
};

export function ProductsPage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { demoPreviewEnabled } = useDemoMode();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('updated_desc');
  const [viewMode, setViewMode] = useState<ViewMode>('table');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const productsQuery = useProducts({
    page,
    page_size: 20,
    search: search.trim() || undefined,
    active: statusFilter === 'all' ? undefined : statusFilter === 'active',
  });

  const createMutation = useCreateProduct();
  const updateMutation = useUpdateProduct(editingProduct?.product_id ?? '');

  const isBackendOffline = productsQuery.isError;
  const usingDemo = isBackendOffline && demoPreviewEnabled;

  const rawProducts = useMemo(
    () => productsQuery.data?.data ?? (usingDemo ? SYNTHETIC_PRODUCTS : []),
    [productsQuery.data, usingDemo],
  );

  const categories = useMemo(() => {
    const unique = new Set(rawProducts.map((p) => p.category).filter(Boolean));
    return Array.from(unique).sort();
  }, [rawProducts]);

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
      header: 'Status & Baseline',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-pill border px-2 py-0.5 text-[11px] font-semibold ${
              row.active
                ? 'border-primary/20 bg-secondary-container text-primary'
                : 'border-outline/25 bg-surface-container text-secondary'
            }`}
          >
            {row.active ? 'Active' : 'Inactive'}
          </span>
          <span
            className={`rounded-pill border px-2 py-0.5 font-mono text-[11px] capitalize ${
              PROFILE_STATUS_CLASSES[row.reference_profile_status]
            }`}
          >
            {row.reference_profile_status.replace('_', ' ')}
          </span>
        </div>
      ),
    },
    {
      key: 'counts',
      header: 'Ref Images / Inspections',
      render: (row) => {
        const refCount = row.reference_image_count ?? row.reference_images?.length;
        const inspCount = row.inspection_count;
        return (
          <div className="font-mono text-xs text-secondary">
            <span>{refCount !== null && refCount !== undefined ? `${refCount} refs` : 'Not available'}</span>
            <span className="mx-1.5 opacity-50">·</span>
            <span>
              {inspCount !== null && inspCount !== undefined
                ? `${inspCount} inspections`
                : 'Not available'}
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
              navigate(`/products/${row.product_id}`);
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
      title="Products"
      breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Products' }]}
    >
      <PageHeader
        title="Product Profiles"
        description="Manage product type inspection profiles, criteria, and reference image baselines."
        actions={
          <>
            <Link to="/product-images">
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
        contextLabel="Product profiles list"
      />

      {/* Search, Filters, Sorting, View Toggle */}
      <FilterBar className="mb-5 justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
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
              placeholder="Search product name, SKU, UUID, or category..."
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

      {productsQuery.isLoading ? (
        <LoadingSkeleton lines={5} />
      ) : isBackendOffline && !demoPreviewEnabled ? (
        <ErrorState
          title="Unable to load products"
          message={productsQuery.error?.message ?? 'Backend API is unavailable.'}
          requestId={productsQuery.error && 'requestId' in productsQuery.error ? String(productsQuery.error.requestId ?? '') : undefined}
          onRetry={() => productsQuery.refetch()}
        />
      ) : viewMode === 'table' ? (
        <DataTable
          columns={columns}
          rows={filteredProducts}
          rowKey={(row) => row.product_id}
          pagination={productsQuery.data?.meta?.pagination}
          onPageChange={setPage}
          onRowClick={(row) => navigate(`/products/${row.product_id}`)}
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
            const refCount = product.reference_image_count ?? product.reference_images?.length;
            const inspCount = product.inspection_count;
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
                    <span>
                      Refs: {refCount !== null && refCount !== undefined ? refCount : 'Not available'}
                    </span>
                    <span>
                      Inspections:{' '}
                      {inspCount !== null && inspCount !== undefined ? inspCount : 'Not available'}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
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
                    <Link to={`/products/${product.product_id}`}>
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
    </AppShell>
  );
}
