import { zodResolver } from '@hookform/resolvers/zod';
import {
  CheckCircle2,
  Cpu,
  Gauge,
  Package,
  RotateCcw,
  Save,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AppShell, PageHeader } from '@/components/layout';
import { Button, Card, ConfirmDialog, DemoDataBanner } from '@/components/ui';
import {
  useProducts,
  useQualityRules,
  useUpdateProduct,
  useUpdateQualityRules,
} from '@/hooks/useApiQueries';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useWorkspaceFallback } from '@/hooks/useWorkspaceData';
import { useScrollCardReveal } from '@/lib/animations/gsapMotion';
import { qualityRulesFormSchema, type QualityRulesFormValues } from '@/lib/schemas/forms';
import { formatLocalTimestamp } from '@/lib/utils/format';
import {
  DEFAULT_QUALITY_RULES,
  resetWorkspaceQualityRules,
  saveWorkspaceQualityRules,
  updateWorkspaceProduct,
} from '@/lib/workspace/workspaceStore';
import type { QualityRules, Severity } from '@/types';

const DEFECT_CATEGORY_OPTIONS = [
  'scratch',
  'dent',
  'crack',
  'chip',
  'crimp defect',
  'label misalignment',
  'print smudge',
  'missing component',
  'unknown anomaly',
] as const;

const SEVERITY_OPTIONS: Array<{ value: Severity; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical' },
];

const MATERIAL_OPTIONS = [
  'Borosilicate Glass',
  'Clear Soda-Lime Glass',
  'High-Density Polyethylene (HDPE)',
  '6061-T6 Anodized Aluminum',
  'Coated Kraft Pharma Board',
  'Stainless Steel 316L',
];

function rulesToFormValues(rules: QualityRules): QualityRulesFormValues {
  return {
    pass_min_score: rules.pass_min_score,
    manual_review_min_score: rules.manual_review_min_score,
    fail_max_score: rules.fail_max_score ?? Math.max(0, rules.manual_review_min_score - 1),
    critical_defect_forces_fail: rules.critical_defect_forces_fail,
    unresolved_anomaly_forces_review: rules.unresolved_anomaly_forces_review,
    severity_penalties: {
      low: rules.severity_penalties.low,
      medium: rules.severity_penalties.medium,
      high: rules.severity_penalties.high,
      critical: rules.severity_penalties.critical,
    },
    allowed_defect_types:
      rules.allowed_defect_types ?? [...(DEFAULT_QUALITY_RULES.allowed_defect_types ?? [])],
    max_acceptable_severity: rules.max_acceptable_severity ?? 'medium',
    max_permitted_defect_count: rules.max_permitted_defect_count ?? 2,
    critical_defect_types:
      rules.critical_defect_types ?? [...(DEFAULT_QUALITY_RULES.critical_defect_types ?? [])],
    detection_confidence_threshold: rules.detection_confidence_threshold ?? 75,
    min_defect_size_px: rules.min_defect_size_px ?? 120,
    detection_sensitivity: rules.detection_sensitivity ?? 'balanced',
    default_material_type: rules.default_material_type ?? 'Borosilicate Glass',
    default_batch_code: rules.default_batch_code ?? 'BATCH-2026-1218-A',
  };
}

export function SettingsPage() {
  const { notify } = useToast();
  const { user, isDemoSession } = useAuth();

  const rulesQuery = useQualityRules();
  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const updateRulesMutation = useUpdateQualityRules();

  const [workspaceVersion, setWorkspaceVersion] = useState(0);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const isBackendOffline = rulesQuery.isError || productsQuery.isError;
  const fallback = useWorkspaceFallback(isBackendOffline, workspaceVersion);

  const activeProducts = useMemo(() => {
    void workspaceVersion;
    const raw =
      productsQuery.data?.data ??
      (productsQuery.isError ? (fallback.workspace?.products ?? []) : []);
    return raw.filter((p) => !p.archived_at && p.active);
  }, [productsQuery.data, productsQuery.isError, fallback.workspace, workspaceVersion]);

  const [selectedProductId, setSelectedProductId] = useState('');
  const selectedProduct =
    activeProducts.find((p) => p.product_id === selectedProductId) ?? activeProducts[0] ?? null;
  const updateProductMutation = useUpdateProduct(selectedProduct?.product_id ?? '');

  const [productCategoryInput, setProductCategoryInput] = useState('');

  useEffect(() => {
    if (!selectedProduct && activeProducts[0]) {
      setSelectedProductId(activeProducts[0].product_id);
    }
  }, [activeProducts, selectedProduct]);

  useEffect(() => {
    if (selectedProduct) {
      setProductCategoryInput(selectedProduct.category);
    }
  }, [selectedProduct]);

  const resolvedRules: QualityRules = useMemo(() => {
    void workspaceVersion;
    if (rulesQuery.data?.data) return rulesQuery.data.data;
    return fallback.workspace?.qualityRules ?? DEFAULT_QUALITY_RULES;
  }, [rulesQuery.data, fallback.workspace, workspaceVersion]);

  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    resolvedRules.updated_at ?? DEFAULT_QUALITY_RULES.updated_at ?? null,
  );

  const scopeRef = useRef<HTMLDivElement>(null);
  useScrollCardReveal(scopeRef, '.gsap-settings-section', [resolvedRules.version]);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isDirty },
  } = useForm<QualityRulesFormValues>({
    resolver: zodResolver(qualityRulesFormSchema),
    defaultValues: rulesToFormValues(resolvedRules),
  });

  useEffect(() => {
    reset(rulesToFormValues(resolvedRules));
    if (resolvedRules.updated_at) {
      setLastSavedAt(resolvedRules.updated_at);
    }
  }, [resolvedRules, reset]);

  const passMin = watch('pass_min_score');
  const reviewMin = watch('manual_review_min_score');
  const allowedDefects = watch('allowed_defect_types') ?? [];
  const criticalDefects = watch('critical_defect_types') ?? [];
  const confidencePct = watch('detection_confidence_threshold') ?? 75;
  const criticalForcesFail = watch('critical_defect_forces_fail');
  const anomalyForcesReview = watch('unresolved_anomaly_forces_review');

  const toggleListValue = (
    field: 'allowed_defect_types' | 'critical_defect_types',
    value: string,
    currentList: string[],
  ) => {
    const exists = currentList.includes(value);
    const next = exists
      ? currentList.filter((item) => item !== value)
      : [...currentList, value];
    setValue(field, next, { shouldDirty: true, shouldValidate: true });
  };

  const handleSaveRules = async (values: QualityRulesFormValues) => {
    const nextRules: QualityRules = {
      ...resolvedRules,
      version: resolvedRules.version || 'v1',
      pass_min_score: values.pass_min_score,
      manual_review_min_score: values.manual_review_min_score,
      fail_max_score: Math.max(0, values.manual_review_min_score - 1),
      critical_defect_forces_fail: values.critical_defect_forces_fail,
      unresolved_anomaly_forces_review: values.unresolved_anomaly_forces_review,
      severity_penalties: values.severity_penalties,
      allowed_defect_types: values.allowed_defect_types,
      max_acceptable_severity: values.max_acceptable_severity,
      max_permitted_defect_count: values.max_permitted_defect_count,
      critical_defect_types: values.critical_defect_types,
      detection_confidence_threshold: values.detection_confidence_threshold,
      min_defect_size_px: values.min_defect_size_px,
      detection_sensitivity: values.detection_sensitivity,
      default_material_type: values.default_material_type,
      default_batch_code: values.default_batch_code,
      updated_at: new Date().toISOString(),
    };

    try {
      if (!isBackendOffline) {
        await updateRulesMutation.mutateAsync({
          pass_min_score: values.pass_min_score,
          manual_review_min_score: values.manual_review_min_score,
          critical_defect_forces_fail: values.critical_defect_forces_fail,
          unresolved_anomaly_forces_review: values.unresolved_anomaly_forces_review,
          severity_penalties: values.severity_penalties,
        });
        if (selectedProduct && productCategoryInput.trim()) {
          await updateProductMutation.mutateAsync({
            category: productCategoryInput.trim(),
          });
        }
      }

      saveWorkspaceQualityRules(user?.user_id, isDemoSession || fallback.isDemo, nextRules);
      if (selectedProduct) {
        updateWorkspaceProduct(
          user?.user_id,
          isDemoSession || fallback.isDemo,
          selectedProduct.product_id,
          {
            category: productCategoryInput.trim() || selectedProduct.category,
            material_type: values.default_material_type,
          },
        );
      }

      setWorkspaceVersion((v) => v + 1);
      setLastSavedAt(nextRules.updated_at ?? new Date().toISOString());
      reset(values);
      notify({
        variant: 'success',
        title: 'Quality rules saved',
        description:
          'Active scoring thresholds, defect criteria, and AI confidence cutoffs are now live.',
      });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Unable to save rules',
        description: err instanceof Error ? err.message : 'Request failed.',
      });
    }
  };

  const handleConfirmReset = async () => {
    setConfirmResetOpen(false);
    try {
      if (!isBackendOffline) {
        await updateRulesMutation.mutateAsync({
          pass_min_score: DEFAULT_QUALITY_RULES.pass_min_score,
          manual_review_min_score: DEFAULT_QUALITY_RULES.manual_review_min_score,
          critical_defect_forces_fail: DEFAULT_QUALITY_RULES.critical_defect_forces_fail,
          unresolved_anomaly_forces_review: DEFAULT_QUALITY_RULES.unresolved_anomaly_forces_review,
          severity_penalties: DEFAULT_QUALITY_RULES.severity_penalties,
        });
      }
      resetWorkspaceQualityRules(user?.user_id, isDemoSession || fallback.isDemo);
      setWorkspaceVersion((v) => v + 1);
      setLastSavedAt(new Date().toISOString());
      reset(rulesToFormValues(DEFAULT_QUALITY_RULES));
      notify({
        variant: 'info',
        title: 'Rules reset to default',
        description: 'Restored standard INSPECTRA QA thresholds and detection settings.',
      });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Failed to reset rules',
        description: err instanceof Error ? err.message : 'Reset error.',
      });
    }
  };

  return (
    <AppShell
      title="Administration"
      breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Administration' }]}
    >
      <div ref={scopeRef} className="space-y-6">
        <DemoDataBanner
          isBackendOffline={isBackendOffline}
          contextLabel="Quality rules & AI inspection configuration"
        />

        <PageHeader
          title="Quality Rules & Settings"
          description="Configure product profiles, allowable defects, score thresholds, AI detection cutoffs, and automated PASS/FAIL/REVIEW rules."
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              {lastSavedAt ? (
                <span className="font-mono text-[11px] text-secondary">
                  Last saved: {formatLocalTimestamp(lastSavedAt)}
                </span>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setConfirmResetOpen(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>RESET TO DEFAULT</span>
              </Button>
              <Button
                type="submit"
                form="quality-rules-form"
                variant="primary"
                size="sm"
                disabled={updateRulesMutation.isPending}
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{updateRulesMutation.isPending ? 'SAVING...' : 'SAVE RULES'}</span>
              </Button>
            </div>
          }
        />

        <form id="quality-rules-form" onSubmit={handleSubmit(handleSaveRules)} className="space-y-5">
          {/* SECTION 1: PRODUCT CONFIGURATION */}
          <Card className="gsap-settings-section p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary-container text-primary">
                <Package className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-inverse-surface">
                  1. Product Configuration
                </h2>
                <p className="mt-0.5 text-xs text-secondary">
                  Select the active product profile, category, material composition, and default
                  inspection batch context.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="settings-product-id"
                  className="text-xs font-semibold text-inverse-surface"
                >
                  Product Name / ID
                </label>
                <select
                  id="settings-product-id"
                  value={selectedProduct?.product_id ?? ''}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-outline/25 bg-surface px-3 text-xs font-medium text-inverse-surface focus:border-primary focus:outline-none"
                >
                  {activeProducts.length === 0 ? (
                    <option value="">No active product profiles</option>
                  ) : (
                    activeProducts.map((p) => (
                      <option key={p.product_id} value={p.product_id}>
                        {p.name} ({p.product_code})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="settings-product-category"
                  className="text-xs font-semibold text-inverse-surface"
                >
                  Product Category
                </label>
                <input
                  id="settings-product-category"
                  type="text"
                  value={productCategoryInput}
                  onChange={(e) => setProductCategoryInput(e.target.value)}
                  placeholder="e.g. Pharmaceutical Glassware"
                  className="mt-1.5 h-10 w-full rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-material-type"
                  className="text-xs font-semibold text-inverse-surface"
                >
                  Material Type
                </label>
                <select
                  id="settings-material-type"
                  {...register('default_material_type')}
                  className="mt-1.5 h-10 w-full rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                >
                  {MATERIAL_OPTIONS.map((mat) => (
                    <option key={mat} value={mat}>
                      {mat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="settings-batch-id"
                  className="text-xs font-semibold text-inverse-surface"
                >
                  Batch ID
                </label>
                <input
                  id="settings-batch-id"
                  type="text"
                  {...register('default_batch_code')}
                  placeholder="BATCH-2026-1218-A"
                  className="mt-1.5 h-10 w-full rounded-xl border border-outline/25 bg-surface px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                />
              </div>
            </div>
          </Card>

          {/* SECTION 2: DEFECT RULES */}
          <Card className="gsap-settings-section p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-error-container text-error">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-inverse-surface">
                  2. Defect Rules
                </h2>
                <p className="mt-0.5 text-xs text-secondary">
                  Control which defect classes are evaluated, permissible count limits, and defect
                  types that enforce immediate FAIL.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-5">
              <div>
                <p className="text-xs font-semibold text-inverse-surface">
                  Allowed Defect Types Evaluated by Pipeline
                </p>
                {errors.allowed_defect_types ? (
                  <p className="mt-1 text-xs text-error">
                    {errors.allowed_defect_types.message}
                  </p>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-2">
                  {DEFECT_CATEGORY_OPTIONS.map((defect) => {
                    const active = allowedDefects.includes(defect);
                    return (
                      <button
                        key={defect}
                        type="button"
                        onClick={() => toggleListValue('allowed_defect_types', defect, allowedDefects)}
                        className={`rounded-pill border px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                          active
                            ? 'border-primary bg-secondary-container text-primary'
                            : 'border-outline/20 bg-surface text-secondary hover:text-inverse-surface'
                        }`}
                      >
                        {defect}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="max-acceptable-severity"
                    className="text-xs font-semibold text-inverse-surface"
                  >
                    Maximum Acceptable Defect Severity
                  </label>
                  <select
                    id="max-acceptable-severity"
                    {...register('max_acceptable_severity')}
                    className="mt-1.5 h-10 w-full rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                  >
                    {SEVERITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="max-permitted-count"
                    className="text-xs font-semibold text-inverse-surface"
                  >
                    Maximum Permitted Defect Count
                  </label>
                  <input
                    id="max-permitted-count"
                    type="number"
                    min={0}
                    max={50}
                    {...register('max_permitted_defect_count')}
                    className="mt-1.5 h-10 w-full rounded-xl border border-outline/25 bg-surface px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-inverse-surface">
                  Critical Defects That Automatically Cause Failure
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DEFECT_CATEGORY_OPTIONS.map((defect) => {
                    const selected = criticalDefects.includes(defect);
                    return (
                      <button
                        key={defect}
                        type="button"
                        onClick={() =>
                          toggleListValue('critical_defect_types', defect, criticalDefects)
                        }
                        className={`rounded-pill border px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                          selected
                            ? 'border-error/40 bg-error-container text-error'
                            : 'border-outline/20 bg-surface text-secondary hover:text-inverse-surface'
                        }`}
                      >
                        {defect}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </Card>

          {/* SECTION 3: QUALITY THRESHOLDS */}
          <Card className="gsap-settings-section p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary-container text-primary">
                <Gauge className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-inverse-surface">
                  3. Quality Thresholds
                </h2>
                <p className="mt-0.5 text-xs text-secondary">
                  Define 0–100 quality score boundaries separating PASS, MANUAL REVIEW, and FAIL
                  batches plus per-severity deduction weights.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-5 lg:grid-cols-3">
              <div>
                <label
                  htmlFor="pass-min-score"
                  className="text-xs font-semibold text-inverse-surface"
                >
                  PASS Minimum Quality Score ({passMin}/100)
                </label>
                <input
                  id="pass-min-score"
                  type="number"
                  min={0}
                  max={100}
                  {...register('pass_min_score')}
                  className="mt-1.5 h-10 w-full rounded-xl border border-outline/25 bg-surface px-3 font-mono text-sm font-semibold text-primary focus:border-primary focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-secondary">
                  Units scoring ≥ {passMin} qualify for automatic PASS when no critical flags
                  trigger.
                </p>
              </div>

              <div>
                <label
                  htmlFor="manual-review-min-score"
                  className="text-xs font-semibold text-inverse-surface"
                >
                  FAIL Cutoff / Manual Review Min Score ({reviewMin}/100)
                </label>
                <input
                  id="manual-review-min-score"
                  type="number"
                  min={0}
                  max={100}
                  {...register('manual_review_min_score')}
                  className="mt-1.5 h-10 w-full rounded-xl border border-outline/25 bg-surface px-3 font-mono text-sm font-semibold text-warning focus:border-primary focus:outline-none"
                />
                {errors.manual_review_min_score ? (
                  <p className="mt-1 text-xs text-error">
                    {errors.manual_review_min_score.message}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-secondary">
                    Scores below {reviewMin} are automatically classified as FAIL.
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-outline-subtle bg-surface p-3.5 text-xs">
                <p className="font-semibold text-inverse-surface">Active Score Bands</p>
                <ul className="mt-2 space-y-1 font-mono text-[11px]">
                  <li className="text-primary">PASS: {passMin} – 100 pts</li>
                  <li className="text-warning">
                    REVIEW: {reviewMin} – {Math.max(0, passMin - 1)} pts
                  </li>
                  <li className="text-error">
                    FAIL: 0 – {Math.max(0, reviewMin - 1)} pts
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              {(['low', 'medium', 'high', 'critical'] as const).map((sev) => (
                <div key={sev} className="rounded-xl border border-outline-subtle bg-surface p-3">
                  <label
                    htmlFor={`penalty-${sev}`}
                    className="block text-[11px] font-semibold uppercase tracking-wider text-secondary"
                  >
                    {sev} Penalty
                  </label>
                  <input
                    id={`penalty-${sev}`}
                    type="number"
                    min={0}
                    max={100}
                    {...register(`severity_penalties.${sev}`)}
                    className="mt-1 h-9 w-full rounded-lg border border-outline/20 bg-surface-card px-2.5 font-mono text-xs font-semibold text-inverse-surface focus:border-primary focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </Card>

          {/* SECTION 4: AI DETECTION SETTINGS */}
          <Card className="gsap-settings-section p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary-container text-primary">
                  <Cpu className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-base font-bold text-inverse-surface">
                    4. AI Detection Settings
                  </h2>
                  <p className="mt-0.5 text-xs text-secondary">
                    Adjust minimum detection confidence, pixel area filter, and pipeline sensitivity.
                  </p>
                </div>
              </div>
              <span className="rounded-pill border border-primary/20 bg-secondary-container px-2.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                Wired to Pipeline Scoring
              </span>
            </div>

            <div className="mt-5 grid gap-5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="confidence-threshold"
                  className="text-xs font-semibold text-inverse-surface"
                >
                  Detection Confidence Threshold ({confidencePct}%)
                </label>
                <input
                  id="confidence-threshold"
                  type="range"
                  min={10}
                  max={99}
                  {...register('detection_confidence_threshold')}
                  className="mt-3 w-full accent-primary"
                />
                <p className="mt-1 text-[11px] text-secondary">
                  Detections below {confidencePct}% confidence are filtered prior to scoring.
                </p>
              </div>

              <div>
                <label
                  htmlFor="min-defect-size"
                  className="text-xs font-semibold text-inverse-surface"
                >
                  Minimum Detectable Defect Size (px²)
                </label>
                <input
                  id="min-defect-size"
                  type="number"
                  min={10}
                  max={10000}
                  {...register('min_defect_size_px')}
                  className="mt-1.5 h-10 w-full rounded-xl border border-outline/25 bg-surface px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-secondary">
                  Noise regions smaller than this pixel footprint are suppressed.
                </p>
              </div>

              <div>
                <label
                  htmlFor="detection-sensitivity"
                  className="text-xs font-semibold text-inverse-surface"
                >
                  Detection Sensitivity
                </label>
                <select
                  id="detection-sensitivity"
                  {...register('detection_sensitivity')}
                  className="mt-1.5 h-10 w-full rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                >
                  <option value="conservative">Conservative (+8% confidence gate)</option>
                  <option value="balanced">Balanced (Default threshold)</option>
                  <option value="high">High (-10% threshold, stricter capture)</option>
                </select>
                <p className="mt-1 text-[11px] text-secondary">
                  Note: Server-side YOLO weights require the FastAPI backend to adjust raw inference.
                </p>
              </div>
            </div>
          </Card>

          {/* SECTION 5: INSPECTION DECISION RULES */}
          <Card className="gsap-settings-section p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary-container text-primary">
                <Sliders className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-inverse-surface">
                  5. Inspection Decision Rules
                </h2>
                <p className="mt-0.5 text-xs text-secondary">
                  Determine how critical defect triggers and ambiguous anomaly scores route units
                  between PASS, MANUAL REVIEW, and FAIL.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-outline-subtle bg-surface p-4">
                <input
                  type="checkbox"
                  {...register('critical_defect_forces_fail')}
                  className="mt-1 h-4 w-4 rounded border-outline/40 accent-primary"
                />
                <div>
                  <p className="text-xs font-bold text-inverse-surface">
                    Automatic Rejection for Critical Defects
                  </p>
                  <p className="mt-1 text-[11px] text-secondary">
                    Forces immediate FAIL status whenever a critical-severity defect or listed
                    critical defect class is localized, regardless of overall numerical score.
                  </p>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-outline-subtle bg-surface p-4">
                <input
                  type="checkbox"
                  {...register('unresolved_anomaly_forces_review')}
                  className="mt-1 h-4 w-4 rounded border-outline/40 accent-primary"
                />
                <div>
                  <p className="text-xs font-bold text-inverse-surface">
                    Manual Review for Uncertain Results
                  </p>
                  <p className="mt-1 text-[11px] text-secondary">
                    Routes units with unknown anomaly-model regions or borderline scores into Quality
                    Control &amp; History so a QA inspector records an explicit disposition.
                  </p>
                </div>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/15 bg-secondary-container/40 px-4 py-3 text-xs">
              <div className="flex items-center gap-2 text-inverse-surface">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  Summary: Score ≥ {passMin} → <strong>PASS</strong> · {reviewMin}–
                  {Math.max(0, passMin - 1)}
                  {anomalyForcesReview ? ' or Anomaly' : ''} → <strong>REVIEW</strong> · &lt;{' '}
                  {reviewMin}
                  {criticalForcesFail ? ' or Critical Defect' : ''} → <strong>FAIL</strong>
                </span>
              </div>
              {isDirty ? (
                <span className="font-mono text-[11px] font-semibold text-warning">
                  Unsaved modifications
                </span>
              ) : null}
            </div>
          </Card>
        </form>

        <ConfirmDialog
          open={confirmResetOpen}
          title="Reset Quality Rules to Default?"
          description="This restores standard INSPECTRA thresholds (PASS ≥ 90, REVIEW 70–89, FAIL < 70), default penalty weights, and confidence settings."
          confirmLabel="Reset to Default"
          destructive
          onConfirm={() => void handleConfirmReset()}
          onCancel={() => setConfirmResetOpen(false)}
        />
      </div>
    </AppShell>
  );
}
