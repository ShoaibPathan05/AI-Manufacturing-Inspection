import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Info, Save } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { AppShell } from '@/components/layout';
import { Button, Card, DemoDataBanner } from '@/components/ui';
import {
  useProducts,
  useQualityRules,
  useUpdateProduct,
  useUpdateQualityRules,
} from '@/hooks/useApiQueries';
import { useAuth } from '@/hooks/useAuth';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useToast } from '@/hooks/useToast';
import {
  SYNTHETIC_PRODUCTS,
  SYNTHETIC_QUALITY_RULES,
  SYNTHETIC_VIAL_IMAGE,
} from '@/lib/demo/syntheticData';
import {
  productFormSchema,
  qualityRulesFormSchema,
  type ProductFormValues,
  type QualityRulesFormValues,
} from '@/lib/schemas/forms';

export function SettingsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const { demoPreviewEnabled } = useDemoMode();

  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const qualityRulesQuery = useQualityRules();

  const isBackendOffline = productsQuery.isError && qualityRulesQuery.isError;

  const products = useMemo(
    () =>
      productsQuery.data?.data ??
      (productsQuery.isError && demoPreviewEnabled ? SYNTHETIC_PRODUCTS : []),
    [productsQuery.data, productsQuery.isError, demoPreviewEnabled],
  );

  const [selectedProductId, setSelectedProductId] = useState('');

  useEffect(() => {
    if (!selectedProductId && products.length > 0) {
      setSelectedProductId(products[0].product_id);
    }
  }, [products, selectedProductId]);

  const activeProduct =
    products.find((p) => p.product_id === selectedProductId) ?? products[0] ?? null;

  const updateProductMutation = useUpdateProduct(activeProduct?.product_id ?? '');
  const updateRulesMutation = useUpdateQualityRules();

  const rules =
    qualityRulesQuery.data?.data ??
    (qualityRulesQuery.isError && demoPreviewEnabled ? SYNTHETIC_QUALITY_RULES : null);

  const productForm = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      product_code: activeProduct?.product_code ?? '',
      name: activeProduct?.name ?? '',
      category: activeProduct?.category ?? '',
      description: activeProduct?.description ?? '',
      active: activeProduct?.active ?? true,
    },
  });

  useEffect(() => {
    if (activeProduct) {
      productForm.reset({
        product_code: activeProduct.product_code,
        name: activeProduct.name,
        category: activeProduct.category,
        description: activeProduct.description ?? '',
        active: activeProduct.active,
      });
    }
  }, [activeProduct, productForm]);

  const rulesForm = useForm<QualityRulesFormValues>({
    resolver: zodResolver(qualityRulesFormSchema),
    defaultValues: rules ?? SYNTHETIC_QUALITY_RULES,
  });

  useEffect(() => {
    if (rules) {
      rulesForm.reset({
        pass_min_score: rules.pass_min_score,
        manual_review_min_score: rules.manual_review_min_score,
        critical_defect_forces_fail: rules.critical_defect_forces_fail,
        unresolved_anomaly_forces_review: rules.unresolved_anomaly_forces_review,
        severity_penalties: rules.severity_penalties,
      });
    }
  }, [rules, rulesForm]);

  const onSaveProduct = async (values: ProductFormValues) => {
    if (!activeProduct) return;
    if (productsQuery.isError) {
      notify({
        variant: 'info',
        title: 'Backend offline — changes not persisted',
        description:
          'Product profile edits require PATCH /api/v1/products/{product_id} on the live backend.',
      });
      return;
    }

    try {
      await updateProductMutation.mutateAsync({
        product_code: values.product_code,
        name: values.name,
        category: values.category,
        description: values.description || undefined,
        active: values.active,
      });
      notify({
        variant: 'success',
        title: 'Product profile saved',
        description: `Updated ${values.name} (${values.product_code}).`,
      });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Failed to save product profile',
        description: err instanceof Error ? err.message : 'Request failed.',
      });
    }
  };

  const onSaveRules = async (values: QualityRulesFormValues) => {
    if (qualityRulesQuery.isError) {
      notify({
        variant: 'info',
        title: 'Backend offline — rules not persisted',
        description:
          'Quality rules require PATCH /api/v1/settings/quality-rules on the live backend.',
      });
      return;
    }

    try {
      await updateRulesMutation.mutateAsync(values);
      notify({
        variant: 'success',
        title: 'Quality rules updated',
        description: 'New scoring thresholds and penalties are now active on the backend.',
      });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Failed to update quality rules',
        description: err instanceof Error ? err.message : 'Request failed.',
      });
    }
  };

  return (
    <AppShell
      title="Settings"
      breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Settings' }]}
    >
      <DemoDataBanner
        isBackendOffline={isBackendOffline}
        contextLabel="Product profile & quality rule settings"
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Station Identity + Product Profile + Quality Rules */}
        <div className="space-y-6 lg:col-span-7">
          {/* Read-only Business & Operator Identity (honest about API v1 boundary) */}
          <Card className="p-6">
            <h2 className="font-display text-base font-semibold text-inverse-surface">
              Business & Operator Station Identity
            </h2>
            <p className="mt-1 text-xs text-secondary">
              Assigned plant and operator identity. Company/user directory updates are managed by
              the factory administrator (no self-service profile mutation endpoint in API v1).
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="settings-operator-email"
                  className="mb-1 block text-xs font-semibold text-secondary"
                >
                  Operator email
                </label>
                <input
                  id="settings-operator-email"
                  type="text"
                  readOnly
                  value={user?.email ?? 'Not signed in'}
                  className="h-10 w-full cursor-not-allowed rounded-xl border border-outline-subtle bg-surface-container/70 px-3 text-xs text-inverse-surface"
                />
              </div>
              <div>
                <label
                  htmlFor="settings-factory-name"
                  className="mb-1 block text-xs font-semibold text-secondary"
                >
                  Company / Factory
                </label>
                <input
                  id="settings-factory-name"
                  type="text"
                  readOnly
                  value={user?.factory_name ?? 'Not configured'}
                  className="h-10 w-full cursor-not-allowed rounded-xl border border-outline-subtle bg-surface-container/70 px-3 text-xs text-inverse-surface"
                />
              </div>
            </div>
          </Card>

          {/* Editable Product Profile -> PATCH /api/v1/products/{product_id} */}
          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Active Product Profile
                </h2>
                <p className="mt-0.5 text-xs text-secondary">
                  Persists via <span className="font-mono">PATCH /api/v1/products/{'{id}'}</span>.
                </p>
              </div>
              {products.length > 0 ? (
                <select
                  aria-label="Select product profile to edit"
                  value={activeProduct?.product_id ?? ''}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="h-9 rounded-xl border border-outline/30 bg-surface-card px-3 text-xs font-semibold text-inverse-surface"
                >
                  {products.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.product_code} — {p.name}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            {activeProduct ? (
              <form
                onSubmit={productForm.handleSubmit(onSaveProduct)}
                className="mt-4 space-y-4"
                noValidate
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-product-name"
                      className="mb-1 block text-xs font-semibold text-inverse-surface"
                    >
                      Product name
                    </label>
                    <input
                      id="settings-product-name"
                      type="text"
                      {...productForm.register('name')}
                      className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                    />
                    {productForm.formState.errors.name ? (
                      <p className="mt-1 text-xs text-error">
                        {productForm.formState.errors.name.message}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="settings-product-code"
                      className="mb-1 block text-xs font-semibold text-inverse-surface"
                    >
                      Product code (SKU)
                    </label>
                    <input
                      id="settings-product-code"
                      type="text"
                      {...productForm.register('product_code')}
                      className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                    />
                    {productForm.formState.errors.product_code ? (
                      <p className="mt-1 text-xs text-error">
                        {productForm.formState.errors.product_code.message}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="settings-product-category"
                    className="mb-1 block text-xs font-semibold text-inverse-surface"
                  >
                    Category
                  </label>
                  <input
                    id="settings-product-category"
                    type="text"
                    {...productForm.register('category')}
                    className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={updateProductMutation.isPending}
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {updateProductMutation.isPending ? 'Saving...' : 'Save Product Profile'}
                    </span>
                  </Button>
                </div>
              </form>
            ) : (
              <p className="mt-4 text-xs text-secondary">No product profiles available.</p>
            )}
          </Card>

          {/* Editable Quality Rules -> GET/PATCH /api/v1/settings/quality-rules */}
          <Card className="p-6">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Quality Scoring & Decision Rules
                </h2>
                <p className="mt-0.5 text-xs text-secondary">
                  Configured via{' '}
                  <span className="font-mono">GET/PATCH /api/v1/settings/quality-rules</span>.
                </p>
              </div>
              {rules ? (
                <span className="rounded-pill bg-secondary-container px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                  Rule {rules.version}
                </span>
              ) : null}
            </div>

            {rules ? (
              <form
                onSubmit={rulesForm.handleSubmit(onSaveRules)}
                className="mt-4 space-y-4"
                noValidate
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="rule-pass-min"
                      className="mb-1 block text-xs font-semibold text-inverse-surface"
                    >
                      PASS minimum score (0–100)
                    </label>
                    <input
                      id="rule-pass-min"
                      type="number"
                      {...rulesForm.register('pass_min_score')}
                      className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="rule-review-min"
                      className="mb-1 block text-xs font-semibold text-inverse-surface"
                    >
                      MANUAL_REVIEW minimum score
                    </label>
                    <input
                      id="rule-review-min"
                      type="number"
                      {...rulesForm.register('manual_review_min_score')}
                      className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {(['low', 'medium', 'high', 'critical'] as const).map((sev) => (
                    <div key={sev}>
                      <label
                        htmlFor={`penalty-${sev}`}
                        className="mb-1 block text-xs font-semibold capitalize text-inverse-surface"
                      >
                        {sev} penalty
                      </label>
                      <input
                        id={`penalty-${sev}`}
                        type="number"
                        {...rulesForm.register(`severity_penalties.${sev}`)}
                        className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-2 text-xs text-inverse-surface">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      {...rulesForm.register('critical_defect_forces_fail')}
                      className="h-4 w-4 rounded accent-primary"
                    />
                    <span>Critical defect forces FAIL regardless of average score</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      {...rulesForm.register('unresolved_anomaly_forces_review')}
                      className="h-4 w-4 rounded accent-primary"
                    />
                    <span>Unresolved unknown anomaly forces MANUAL_REVIEW</span>
                  </label>
                </div>

                <div className="flex justify-end">
                  <Button type="submit" variant="primary" disabled={updateRulesMutation.isPending}>
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>{updateRulesMutation.isPending ? 'Saving...' : 'Save Quality Rules'}</span>
                  </Button>
                </div>
              </form>
            ) : (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-surface-container/60 p-3 text-xs text-secondary">
                <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Quality rules unavailable while backend is offline and Demo Preview is hidden.</span>
              </div>
            )}
          </Card>
        </div>

        {/* Right Column: Product Reference Images & Camera Readiness */}
        <div className="space-y-6 lg:col-span-5">
          <Card className="p-6">
            <h2 className="font-display text-base font-semibold text-inverse-surface">
              Product Reference Images
            </h2>
            <p className="mt-1 text-xs text-secondary">
              Need to change or add golden-sample normal images used for anomaly baseline scanning?
            </p>

            {activeProduct ? (
              <div className="mt-4 flex items-center gap-3.5 rounded-xl border border-outline-subtle bg-surface p-3.5">
                <img
                  src={SYNTHETIC_VIAL_IMAGE}
                  alt={activeProduct.name}
                  className="h-14 w-14 shrink-0 rounded-lg border border-outline-subtle bg-[#E7E5DE] object-contain"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-inverse-surface">
                    {activeProduct.name}
                  </p>
                  <p className="mt-0.5 text-xs text-secondary">
                    Baseline status:{' '}
                    <span className="font-mono font-semibold capitalize text-primary">
                      {activeProduct.reference_profile_status.replace('_', ' ')}
                    </span>
                  </p>
                </div>
              </div>
            ) : null}

            <Link
              to={activeProduct ? `/products/${activeProduct.product_id}` : '/product-images'}
              className="mt-4 block"
            >
              <Button variant="secondary" className="w-full">
                <span>Change Product Images</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
          </Card>

          <Card className="p-6">
            <h2 className="font-display text-base font-semibold text-inverse-surface">
              Camera & Line Readiness
            </h2>
            <p className="mt-1 text-xs text-secondary">
              Check connected browser webcam devices and review RTSP/IP camera integration status.
            </p>
            <Link to="/settings/cameras" className="mt-4 block">
              <Button variant="secondary" className="w-full">
                <span>Configure Station Cameras</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
