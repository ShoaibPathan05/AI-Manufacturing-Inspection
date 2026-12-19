import {
  AlertTriangle,
  BarChart3,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Gauge,
  Loader2,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SelectedUnitInspection } from '@/components/inspection';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  Card,
  ConfirmDialog,
  DecisionBadge,
  DemoDataBanner,
  EmptyState,
  FilterBar,
  InspectraLogo,
  LoadingSkeleton,
  SeverityBadge,
  StatCard,
} from '@/components/ui';
import { useAppPath } from '@/hooks/useAppPath';
import { useInspections, useProducts, useRequestReport } from '@/hooks/useApiQueries';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useWorkspaceFallback } from '@/hooks/useWorkspaceData';
import { deleteReferenceBlob } from '@/lib/storage/referenceImageStore';
import { deleteWorkspaceInspection } from '@/lib/workspace/workspaceStore';
import { computeRealQualityAnalytics } from '@/lib/analytics/analyticsEngine';
import {
  computeReconciledTotals,
  filterInspectionsForReport,
  resolveReportDateBounds,
  toLocalDateKey,
  type ReportRangeMode,
} from '@/lib/analytics/inspectionMetrics';
import { useChartReveal, useScopedEntrance } from '@/lib/animations/gsapMotion';
import { reportsApi } from '@/lib/api';
import { SYNTHETIC_REFERENCE_IMAGES } from '@/lib/demo/syntheticData';
import {
  buildInspectraReportCsvBlob,
  buildInspectraReportPdfBlob,
} from '@/lib/reports/pdfReportBuilder';
import { DEFAULT_QUALITY_RULES } from '@/lib/workspace/workspaceStore';
import { formatLocalTimestamp } from '@/lib/utils/format';
import type { Decision, Defect, Inspection, Severity } from '@/types';

type InspectionFilterTab =
  | 'all'
  | 'rejected'
  | 'passed'
  | 'review'
  | 'crack'
  | 'scratch'
  | 'dent'
  | 'anomaly'
  | 'critical'
  | 'high'
  | 'medium';

const INSPECTION_FILTERS: Array<{ id: InspectionFilterTab; label: string }> = [
  { id: 'all', label: 'All Inspections' },
  { id: 'rejected', label: 'Rejected / Defective' },
  { id: 'passed', label: 'Passed' },
  { id: 'review', label: 'Pending Review' },
  { id: 'crack', label: 'Cracks' },
  { id: 'scratch', label: 'Scratches' },
  { id: 'dent', label: 'Dents' },
  { id: 'anomaly', label: 'Unknown Anomalies' },
  { id: 'critical', label: 'Critical Defects' },
  { id: 'high', label: 'High Severity' },
  { id: 'medium', label: 'Medium Severity' },
];

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function getHighestSeverity(defects: Defect[]): Severity | null {
  if (defects.length === 0) return null;
  return defects.reduce<Severity>(
    (best, d) => (SEVERITY_RANK[d.severity] > SEVERITY_RANK[best] ? d.severity : best),
    defects[0].severity,
  );
}

function matchesTab(item: Inspection, tab: InspectionFilterTab): boolean {
  if (tab === 'all') return true;
  if (tab === 'rejected') {
    return item.decision === 'FAIL' || item.status === 'failed' || item.defects.length > 0;
  }
  if (tab === 'passed') return item.decision === 'PASS';
  if (tab === 'review') return item.decision === 'MANUAL_REVIEW';
  if (tab === 'crack') return item.defects.some((d) => d.defect_type.toLowerCase().includes('crack'));
  if (tab === 'scratch') return item.defects.some((d) => d.defect_type.toLowerCase().includes('scratch'));
  if (tab === 'dent') return item.defects.some((d) => d.defect_type.toLowerCase().includes('dent'));
  if (tab === 'anomaly') {
    return item.defects.some(
      (d) => d.source === 'anomaly_model' || d.defect_type.toLowerCase().includes('anomaly'),
    );
  }
  if (tab === 'critical') return item.defects.some((d) => d.severity === 'critical');
  if (tab === 'high') return item.defects.some((d) => d.severity === 'high');
  if (tab === 'medium') return item.defects.some((d) => d.severity === 'medium');
  return true;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function QualityControlPage() {
  const appPath = useAppPath();
  const { notify } = useToast();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [deletingUnit, setDeletingUnit] = useState<Inspection | null>(null);

  const initialSection = searchParams.get('tab') === 'reports' ? 'reports' : 'ledger';
  const [activeSection, setActiveSection] = useState<'ledger' | 'reports'>(initialSection);

  useEffect(() => {
    if (searchParams.get('tab') === 'reports') {
      setActiveSection('reports');
    }
  }, [searchParams]);

  const [filterTab, setFilterTab] = useState<InspectionFilterTab>('all');
  const [search, setSearch] = useState('');
  const [productId, setProductId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);
  const [workspaceVersion, setWorkspaceVersion] = useState(0);

  // Comprehensive Report Generation State
  const [reportMode, setReportMode] = useState<ReportRangeMode>('one_day');
  const [reportUnitId, setReportUnitId] = useState('');
  const [reportProductId, setReportProductId] = useState('');
  const [reportSingleDate, setReportSingleDate] = useState(() => toLocalDateKey(new Date()));
  const [reportDateFrom, setReportDateFrom] = useState('');
  const [reportDateTo, setReportDateTo] = useState('');
  const [reportDecision, setReportDecision] = useState<Decision | ''>('');
  const [reportDefectCategory, setReportDefectCategory] = useState('');
  const [reportProductCategory, setReportProductCategory] = useState('');
  const [reportSeverity, setReportSeverity] = useState<Severity | ''>('');

  const pageScopeRef = useRef<HTMLDivElement>(null);

  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const inspectionsQuery = useInspections({
    page: 1,
    page_size: 200,
    search: search.trim() || undefined,
    product_id: productId || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
  });
  const requestReportMutation = useRequestReport();

  const isBackendOffline = inspectionsQuery.isError;
  const fallback = useWorkspaceFallback(isBackendOffline, workspaceVersion);
  const usingDemo = fallback.isDemo;

  const products = useMemo(
    () =>
      productsQuery.data?.data ??
      (productsQuery.isError ? (fallback.workspace?.products ?? []) : []),
    [productsQuery.data, productsQuery.isError, fallback.workspace],
  );

  // ALL inspection records in workspace (PASS, FAIL, MANUAL_REVIEW)
  const allInspections = useMemo(() => {
    void workspaceVersion;
    return (
      inspectionsQuery.data?.data ??
      (isBackendOffline ? (fallback.workspace?.inspections ?? []) : [])
    );
  }, [inspectionsQuery.data, isBackendOffline, fallback.workspace, workspaceVersion]);

  const overviewTotals = useMemo(
    () => computeReconciledTotals(allInspections),
    [allInspections],
  );

  const filteredInspections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allInspections.filter((item) => {
      if (!matchesTab(item, filterTab)) return false;
      if (productId && item.product_id !== productId) return false;

      const localDay = toLocalDateKey(item.completed_at ?? item.created_at);
      if (dateFrom && (!localDay || localDay < dateFrom)) return false;
      if (dateTo && (!localDay || localDay > dateTo)) return false;

      if (!q) return true;
      return (
        (item.serial_number ?? '').toLowerCase().includes(q) ||
        (item.product_code ?? '').toLowerCase().includes(q) ||
        (item.product_id ?? '').toLowerCase().includes(q) ||
        item.inspection_id.toLowerCase().includes(q) ||
        (item.product_name ?? '').toLowerCase().includes(q) ||
        item.defects.some((d) => d.defect_type.toLowerCase().includes(q))
      );
    });
  }, [allInspections, filterTab, productId, dateFrom, dateTo, search]);

  const requestedId = searchParams.get('inspectionId');
  const selectedInspection = useMemo(() => {
    return (
      filteredInspections.find((i) => i.inspection_id === requestedId) ??
      allInspections.find((i) => i.inspection_id === requestedId) ??
      filteredInspections[0] ??
      null
    );
  }, [filteredInspections, allInspections, requestedId]);

  const productCategories = useMemo(() => {
    const set = new Set(products.map((p) => p.category).filter(Boolean));
    return Array.from(set).sort();
  }, [products]);

  const defectCategoryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const insp of allInspections) {
      for (const d of insp.defects) {
        if (d.defect_type) set.add(d.defect_type);
      }
    }
    return Array.from(set).sort();
  }, [allInspections]);

  // Filtered records for Report Generation Panel
  const reportDateBounds = useMemo(
    () =>
      resolveReportDateBounds(
        reportMode,
        reportSingleDate,
        reportDateFrom,
        reportDateTo,
      ),
    [reportMode, reportSingleDate, reportDateFrom, reportDateTo],
  );

  const reportRecords = useMemo(
    () =>
      filterInspectionsForReport(allInspections, products, {
        mode: reportMode,
        inspectionId: reportMode === 'individual' ? reportUnitId || undefined : undefined,
        productId: reportProductId || undefined,
        singleDate: reportSingleDate,
        dateFrom: reportDateFrom,
        dateTo: reportDateTo,
        decision: reportDecision,
        defectCategory: reportDefectCategory,
        productCategory: reportProductCategory,
        severity: reportSeverity,
      }),
    [
      allInspections,
      products,
      reportMode,
      reportUnitId,
      reportProductId,
      reportSingleDate,
      reportDateFrom,
      reportDateTo,
      reportDecision,
      reportDefectCategory,
      reportProductCategory,
      reportSeverity,
    ],
  );

  const reportTotals = useMemo(
    () => computeReconciledTotals(reportRecords),
    [reportRecords],
  );

  const reportAnalytics = useMemo(
    () =>
      computeRealQualityAnalytics({
        inspections: reportRecords,
        products,
        batches: fallback.workspace?.batches ?? [],
        granularity: 'daily',
      }),
    [reportRecords, products, fallback.workspace],
  );

  const generatedReportId = useMemo(
    () => `RPT-${toLocalDateKey(new Date()).replace(/-/g, '')}-${reportMode.toUpperCase()}`,
    [reportMode],
  );

  useScopedEntrance(pageScopeRef, '.gsap-qc-panel', {
    y: 10,
    duration: 0.34,
    stagger: 0.05,
  });

  useChartReveal(pageScopeRef, '.gsap-report-summary', [activeSection, reportRecords.length]);

  const resetFilters = () => {
    setFilterTab('all');
    setSearch('');
    setProductId('');
    setDateFrom('');
    setDateTo('');
  };

  const handleDownloadUnitReport = async (inspection: Inspection) => {
    if (isBackendOffline) {
      const unitLabel =
        inspection.serial_number ??
        inspection.product_code ??
        inspection.inspection_id.slice(0, 10);
      const matchedProd = products.find((p) => p.product_id === inspection.product_id);
      const refs =
        matchedProd?.reference_images ??
        SYNTHETIC_REFERENCE_IMAGES[inspection.product_id] ??
        [];
      const pdfBlob = await buildInspectraReportPdfBlob({
        reportId: `RPT-${inspection.inspection_id.slice(0, 8).toUpperCase()}`,
        reportTitle: `Individual Product Inspection Report — ${unitLabel}`,
        dateRangeLabel: toLocalDateKey(inspection.completed_at ?? inspection.created_at),
        generatedAt: new Date().toLocaleString(),
        isDemo: usingDemo || Boolean(inspection.is_demo),
        inspections: [inspection],
        qualityRules: fallback.workspace?.qualityRules ?? DEFAULT_QUALITY_RULES,
        referenceImages: refs,
      });
      triggerBlobDownload(pdfBlob, `inspectra-unit-${unitLabel}.pdf`);
      notify({
        variant: 'success',
        title: 'PDF Product Report Downloaded',
        description: `Saved traceable PDF report for ${unitLabel}.`,
      });
      return;
    }

    setIsDownloadingReport(true);
    try {
      const requested = await requestReportMutation.mutateAsync({
        report_type: 'inspection',
        inspection_id: inspection.inspection_id,
      });
      const reportId = requested.data.report_id;

      for (let attempt = 0; attempt < 15; attempt += 1) {
        const statusRes = await reportsApi.getById(reportId);
        if (statusRes.data.status === 'completed' && statusRes.data.download_url) {
          window.open(statusRes.data.download_url, '_blank', 'noopener,noreferrer');
          notify({ variant: 'success', title: 'Product Report Ready' });
          setIsDownloadingReport(false);
          return;
        }
        if (statusRes.data.status === 'failed') {
          throw new Error(statusRes.data.error_message ?? 'Report generation failed.');
        }
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
      }
      throw new Error('Report generation timed out.');
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Unable to generate report',
        description: err instanceof Error ? err.message : 'Report generation failed.',
      });
    } finally {
      setIsDownloadingReport(false);
    }
  };

  const handleDownloadAggregatedPdf = async () => {
    if (!isBackendOffline) {
      setIsDownloadingReport(true);
      try {
        const requested = await requestReportMutation.mutateAsync({
          report_type: reportMode === 'individual' && reportUnitId ? 'inspection' : 'summary',
          inspection_id: reportMode === 'individual' ? reportUnitId || undefined : undefined,
          product_id: reportProductId || undefined,
          date_from: reportDateBounds.startDate ?? undefined,
          date_to: reportDateBounds.endDate ?? undefined,
        });
        const reportId = requested.data.report_id;
        for (let attempt = 0; attempt < 15; attempt += 1) {
          const statusRes = await reportsApi.getById(reportId);
          if (statusRes.data.status === 'completed' && statusRes.data.download_url) {
            window.open(statusRes.data.download_url, '_blank', 'noopener,noreferrer');
            notify({ variant: 'success', title: 'Server PDF Report Ready' });
            setIsDownloadingReport(false);
            return;
          }
          if (statusRes.data.status === 'failed') {
            throw new Error(statusRes.data.error_message ?? 'Server report failed.');
          }
          await new Promise((resolve) => window.setTimeout(resolve, 1000));
        }
      } catch (err) {
        notify({
          variant: 'error',
          title: 'Server PDF unavailable',
          description: err instanceof Error ? err.message : 'Falling back to local PDF export.',
        });
      } finally {
        setIsDownloadingReport(false);
      }
    }

    const pdfBlob = await buildInspectraReportPdfBlob({
      reportId: generatedReportId,
      reportTitle: reportDateBounds.label,
      dateRangeLabel: reportDateBounds.label,
      generatedAt: new Date().toLocaleString(),
      isDemo: usingDemo,
      inspections: reportRecords,
      qualityRules: fallback.workspace?.qualityRules ?? DEFAULT_QUALITY_RULES,
    });
    triggerBlobDownload(pdfBlob, `inspectra-${reportMode}-report.pdf`);
    notify({
      variant: 'success',
      title: 'PDF Report Downloaded',
      description: `Exported ${reportRecords.length} matching records for ${reportDateBounds.label}.`,
    });
  };

  const handleDownloadCsv = () => {
    const csvBlob = buildInspectraReportCsvBlob(reportRecords);
    triggerBlobDownload(csvBlob, `inspectra-${reportMode}-report.csv`);
    notify({
      variant: 'success',
      title: 'CSV Export Downloaded',
      description: `Exported ${reportRecords.length} records to CSV.`,
    });
  };

  return (
    <AppShell
      title="Quality Control, History & Reporting"
      breadcrumbs={[
        { label: 'Overview', to: '/dashboard' },
        { label: 'Quality Control & History' },
      ]}
    >
      <div ref={pageScopeRef} className="space-y-6">
        <PageHeader
          title="Quality Control, Inspection History & Reporting Centre"
          description="Central hub for all inspected units, rejected defect triage, multi-angle coverage verification, human review audits, and PDF/CSV quality reporting."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Quality Control workspace section"
                className="inline-flex rounded-pill border border-outline-subtle bg-surface-card p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSection === 'ledger'}
                  onClick={() => setActiveSection('ledger')}
                  className={`rounded-pill px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    activeSection === 'ledger'
                      ? 'bg-primary text-white shadow-card'
                      : 'text-secondary hover:text-inverse-surface'
                  }`}
                >
                  Inspection Ledger ({allInspections.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSection === 'reports'}
                  onClick={() => setActiveSection('reports')}
                  className={`rounded-pill px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    activeSection === 'reports'
                      ? 'bg-primary text-white shadow-card'
                      : 'text-secondary hover:text-inverse-surface'
                  }`}
                >
                  Report Generator & Exports
                </button>
              </div>

              <Link to={appPath('/inspections/continuous')}>
                <Button variant="primary">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Continuous Inspection</span>
                </Button>
              </Link>
            </div>
          }
        />

        <DemoDataBanner
          isBackendOffline={isBackendOffline}
          contextLabel="Inspection history, human reviews, and PDF report generator"
        />

        {/* OVERVIEW KPI METRICS STRIP (Reconciled with actual inspection records) */}
        <div className="gsap-qc-panel grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <StatCard
            label="Total Inspected"
            value={overviewTotals.totalInspections.toLocaleString()}
            icon={<ClipboardCheck className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <StatCard
            label="Passed Products"
            value={overviewTotals.passedCount.toLocaleString()}
            tone="primary"
            icon={<CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <StatCard
            label="Rejected Products"
            value={overviewTotals.rejectedCount.toLocaleString()}
            tone="error"
            icon={<ShieldAlert className="h-4 w-4 text-error" aria-hidden="true" />}
          />
          <StatCard
            label="Pending Reviews"
            value={overviewTotals.pendingReviewCount.toLocaleString()}
            tone="warning"
            icon={<AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />}
          />
          <StatCard
            label="Rejection Rate"
            value={`${overviewTotals.rejectionRate}%`}
            tone="error"
            icon={<BarChart3 className="h-4 w-4 text-error" aria-hidden="true" />}
          />
          <StatCard
            label="Average Quality Score"
            value={
              overviewTotals.averageQualityScore !== null
                ? `${overviewTotals.averageQualityScore} / 100`
                : 'N/A'
            }
            tone="primary"
            icon={<Gauge className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
        </div>

        {/* SECTION A: ALL INSPECTIONS & SELECTED UNIT DETAILS */}
        {activeSection === 'ledger' ? (
          <>
            <div className="gsap-qc-panel flex flex-wrap gap-1.5">
              {INSPECTION_FILTERS.map((tab) => {
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className={`rounded-pill px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-primary text-white shadow-card'
                        : 'border border-outline-subtle bg-surface-card text-secondary hover:bg-surface-container hover:text-inverse-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <FilterBar className="gsap-qc-panel">
              <div className="relative min-w-[220px] flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Unit ID, Product Name, Inspection ID, or defect..."
                  aria-label="Search inspected products"
                  className="h-9 w-full rounded-xl border border-outline/25 bg-surface pl-9 pr-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter by product"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
              >
                <option value="">All Products</option>
                {products.map((p) => (
                  <option key={p.product_id} value={p.product_id}>
                    {p.name} ({p.product_code})
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="From date"
                className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface focus:border-primary focus:outline-none"
              />

              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="To date"
                className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface focus:border-primary focus:outline-none"
              />

              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </Button>
            </FilterBar>

            {inspectionsQuery.isLoading ? (
              <LoadingSkeleton lines={8} />
            ) : (
              <div className="grid gap-6 xl:grid-cols-12">
                {/* Left: Complete Inspection Ledger Table */}
                <Card className="gsap-qc-panel p-5 xl:col-span-7">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-semibold text-inverse-surface">
                        Inspection Records ({filteredInspections.length})
                      </h2>
                      <p className="text-xs text-secondary">
                        Select any unit to inspect defect overlays, multi-angle coverage, human
                        audit status, or export a traceable PDF report.
                      </p>
                    </div>
                  </div>

                  {filteredInspections.length === 0 ? (
                    <EmptyState
                      title="No inspection records found"
                      description={
                        allInspections.length === 0
                          ? 'No inspection records exist in this workspace yet. Run Continuous Inspection to capture units.'
                          : 'No inspection records match the active search or category filters.'
                      }
                      icon={<FileText className="h-5 w-5" aria-hidden="true" />}
                    />
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-outline-subtle">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-outline-subtle bg-surface-container/60 text-secondary">
                            <th className="px-3.5 py-2.5 font-medium">Unit / Product</th>
                            <th className="px-3.5 py-2.5 font-medium">Primary Defect</th>
                            <th className="px-3.5 py-2.5 font-medium">Severity</th>
                            <th className="px-3.5 py-2.5 font-medium">Score</th>
                            <th className="px-3.5 py-2.5 font-medium">Status</th>
                            <th className="px-3.5 py-2.5 text-right font-medium">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-subtle">
                          {filteredInspections.map((row) => {
                            const isSelected =
                              selectedInspection?.inspection_id === row.inspection_id;
                            const primaryDefect = row.defects[0];
                            const extraDefects = Math.max(0, row.defects.length - 1);
                            const maxSeverity = getHighestSeverity(row.defects);

                            return (
                              <tr
                                key={row.inspection_id}
                                onClick={() =>
                                  setSearchParams(
                                    { inspectionId: row.inspection_id },
                                    { replace: true },
                                  )
                                }
                                className={`cursor-pointer transition-colors ${
                                  isSelected
                                    ? 'bg-secondary-container/45'
                                    : 'hover:bg-surface-container/45'
                                }`}
                              >
                                <td className="px-3.5 py-3">
                                  <p className="font-mono font-semibold text-inverse-surface">
                                    {row.serial_number ??
                                      row.product_code ??
                                      row.inspection_id.slice(0, 12)}
                                  </p>
                                  <p className="text-[11px] text-secondary">
                                    {row.product_name ?? 'Unclassified Unit'}
                                  </p>
                                  <p className="mt-0.5 font-mono text-[10px] text-secondary">
                                    {row.inspection_id.slice(0, 8)} ·{' '}
                                    {formatLocalTimestamp(row.created_at)}
                                  </p>
                                </td>

                                <td className="px-3.5 py-3">
                                  <p className="font-medium capitalize text-inverse-surface">
                                    {primaryDefect
                                      ? primaryDefect.source === 'anomaly_model'
                                        ? 'Unknown anomaly'
                                        : primaryDefect.defect_type
                                      : row.decision === 'PASS'
                                        ? 'No defects'
                                        : row.status === 'failed'
                                          ? 'Processing failure'
                                          : 'Flagged check'}
                                  </p>
                                  {extraDefects > 0 ? (
                                    <p className="text-[11px] text-secondary">
                                      +{extraDefects} other {extraDefects === 1 ? 'defect' : 'defects'}
                                    </p>
                                  ) : null}
                                </td>

                                <td className="px-3.5 py-3">
                                  {maxSeverity ? (
                                    <SeverityBadge severity={maxSeverity} />
                                  ) : (
                                    <span className="text-[11px] text-secondary">None</span>
                                  )}
                                </td>

                                <td className="px-3.5 py-3 font-mono font-semibold tabular-nums text-inverse-surface">
                                  {row.quality_score !== null && row.quality_score !== undefined
                                    ? `${row.quality_score} / 100`
                                    : 'N/A'}
                                </td>

                                <td className="px-3.5 py-3">
                                  <div className="flex flex-col items-start gap-1">
                                    <DecisionBadge decision={row.decision} />
                                    <span className="font-mono text-[10px] capitalize text-secondary">
                                      Review: {row.review_state ?? 'pending'}
                                    </span>
                                  </div>
                                </td>

                                <td className="px-3.5 py-3 text-right">
                                  <div className="flex items-center justify-end gap-1">
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSearchParams(
                                          { inspectionId: row.inspection_id },
                                          { replace: true },
                                        );
                                      }}
                                    >
                                      View Details
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      aria-label={`Delete record ${row.serial_number ?? row.inspection_id}`}
                                      className="text-error hover:bg-error-container/60 hover:text-error"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setDeletingUnit(row);
                                      }}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>

                {/* Right: Shared SelectedUnitInspection Detail View */}
                <div className="gsap-qc-panel xl:col-span-5">
                  {!selectedInspection ? (
                    <Card className="p-5">
                      <EmptyState
                        title="Select an inspected product"
                        description="Click any row in the Inspection Records table to inspect defect overlays, multi-angle coverage, and report exports."
                        icon={<FileText className="h-5 w-5" aria-hidden="true" />}
                      />
                    </Card>
                  ) : (
                    <SelectedUnitInspection
                      inspection={selectedInspection}
                      isBackendOffline={isBackendOffline}
                      isDownloadingReport={isDownloadingReport}
                      onDownloadReport={(item) => void handleDownloadUnitReport(item)}
                      onReviewSubmitted={() => {
                        setWorkspaceVersion((v) => v + 1);
                        void inspectionsQuery.refetch();
                      }}
                    />
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          /* SECTION B: COMPLETE MULTI-MODE REPORT GENERATION & EXPORT PANEL */
          <div className="grid gap-6 xl:grid-cols-12">
            {/* Left: Filters & Report Mode Selector (4 cols) */}
            <Card className="gsap-qc-panel space-y-4 p-5 xl:col-span-4">
              <div>
                <h2 className="font-display text-base font-bold text-inverse-surface">
                  Report Scope & Filters
                </h2>
                <p className="mt-0.5 text-xs text-secondary">
                  Select an individual unit or aggregated date boundary using local plant timezone.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-inverse-surface">Report Type</label>
                <div className="grid gap-1.5">
                  {(
                    [
                      { id: 'individual', label: '1. Individual Product Report' },
                      { id: 'one_day', label: '2. One-Day Report (Today)' },
                      { id: 'custom_day', label: '3. Custom Single-Day Report' },
                      { id: 'current_month', label: '4. Current Month Report' },
                      { id: 'custom_range', label: '5. Custom Date-Range Report' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setReportMode(m.id)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                        reportMode === m.id
                          ? 'border-primary bg-primary text-white shadow-card'
                          : 'border-outline-subtle bg-surface text-inverse-surface hover:bg-surface-container'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {reportMode === 'individual' ? (
                <div className="space-y-2">
                  <label htmlFor="report-unit-select" className="block text-xs font-semibold text-inverse-surface">
                    Select Unit / Inspection
                  </label>
                  <select
                    id="report-unit-select"
                    value={reportUnitId}
                    onChange={(e) => setReportUnitId(e.target.value)}
                    className="h-9 w-full rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                  >
                    <option value="">All matching units</option>
                    {allInspections.map((i) => (
                      <option key={i.inspection_id} value={i.inspection_id}>
                        {i.serial_number ?? i.product_code ?? i.inspection_id.slice(0, 10)} —{' '}
                        {i.decision ?? 'PENDING'} ({toLocalDateKey(i.created_at)})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {reportMode === 'custom_day' ? (
                <div>
                  <label htmlFor="report-single-date" className="mb-1 block text-xs font-semibold text-inverse-surface">
                    Inspection Day
                  </label>
                  <input
                    id="report-single-date"
                    type="date"
                    value={reportSingleDate}
                    onChange={(e) => setReportSingleDate(e.target.value)}
                    className="h-9 w-full rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                  />
                </div>
              ) : null}

              {reportMode === 'custom_range' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="report-from" className="mb-1 block text-xs font-semibold text-inverse-surface">
                      Start Date
                    </label>
                    <input
                      id="report-from"
                      type="date"
                      value={reportDateFrom}
                      onChange={(e) => setReportDateFrom(e.target.value)}
                      className="h-9 w-full rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="report-to" className="mb-1 block text-xs font-semibold text-inverse-surface">
                      End Date
                    </label>
                    <input
                      id="report-to"
                      type="date"
                      value={reportDateTo}
                      onChange={(e) => setReportDateTo(e.target.value)}
                      className="h-9 w-full rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>
              ) : null}

              {/* Optional Filters */}
              <div className="grid grid-cols-2 gap-2.5 border-t border-outline-subtle pt-3">
                <div>
                  <label htmlFor="report-decision" className="mb-1 block text-[11px] font-semibold text-secondary">
                    Decision Filter
                  </label>
                  <select
                    id="report-decision"
                    value={reportDecision}
                    onChange={(e) => setReportDecision(e.target.value as Decision | '')}
                    className="h-9 w-full rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface"
                  >
                    <option value="">All Decisions</option>
                    <option value="PASS">PASS</option>
                    <option value="FAIL">FAIL</option>
                    <option value="MANUAL_REVIEW">REVIEW</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="report-severity" className="mb-1 block text-[11px] font-semibold text-secondary">
                    Severity Filter
                  </label>
                  <select
                    id="report-severity"
                    value={reportSeverity}
                    onChange={(e) => setReportSeverity(e.target.value as Severity | '')}
                    className="h-9 w-full rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface"
                  >
                    <option value="">All Severities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="report-defect-cat" className="mb-1 block text-[11px] font-semibold text-secondary">
                    Defect Category
                  </label>
                  <select
                    id="report-defect-cat"
                    value={reportDefectCategory}
                    onChange={(e) => setReportDefectCategory(e.target.value)}
                    className="h-9 w-full rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface"
                  >
                    <option value="">All Defects</option>
                    {defectCategoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="report-prod-cat" className="mb-1 block text-[11px] font-semibold text-secondary">
                    Product Category
                  </label>
                  <select
                    id="report-prod-cat"
                    value={reportProductCategory}
                    onChange={(e) => setReportProductCategory(e.target.value)}
                    className="h-9 w-full rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface"
                  >
                    <option value="">All Categories</option>
                    {productCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="report-product-filter" className="mb-1 block text-[11px] font-semibold text-secondary">
                  Product Profile
                </label>
                <select
                  id="report-product-filter"
                  value={reportProductId}
                  onChange={(e) => setReportProductId(e.target.value)}
                  className="h-9 w-full rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface"
                >
                  <option value="">All Product Profiles</option>
                  {products.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.name} ({p.product_code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 border-t border-outline-subtle pt-3">
                <Button
                  variant="primary"
                  size="md"
                  className="w-full"
                  disabled={isDownloadingReport}
                  onClick={() => void handleDownloadAggregatedPdf()}
                >
                  {isDownloadingReport ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Download PDF Report</span>
                </Button>

                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" size="sm" onClick={handleDownloadCsv}>
                    <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Export CSV</span>
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => window.print()}>
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Print View</span>
                  </Button>
                </div>
              </div>
            </Card>

            {/* Right: Live INSPECTRA Formatted Report Preview (8 cols) */}
            <Card className="gsap-report-summary space-y-5 p-6 xl:col-span-8">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-outline-subtle pb-4">
                <div className="space-y-1">
                  <InspectraLogo size="sm" showTagline />
                  <h2 className="mt-2 font-display text-lg font-bold text-inverse-surface">
                    {reportDateBounds.label}
                  </h2>
                  <p className="font-mono text-xs text-secondary">
                    Report ID: {generatedReportId} · Generated {new Date().toLocaleDateString()}
                    {usingDemo ? ' · DEMO SANDBOX DATA' : ''}
                  </p>
                </div>
                <span className="rounded-pill border border-primary/20 bg-secondary-container px-3 py-1 font-mono text-xs font-semibold text-primary">
                  {reportRecords.length} Matching Records
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-xl border border-outline-subtle bg-surface p-3">
                  <p className="text-[11px] text-secondary">Total Inspected</p>
                  <p className="mt-1 font-display text-lg font-bold text-inverse-surface">
                    {reportTotals.totalInspections}
                  </p>
                </div>
                <div className="rounded-xl border border-primary/20 bg-secondary-container/55 p-3">
                  <p className="text-[11px] text-primary">Passed</p>
                  <p className="mt-1 font-display text-lg font-bold text-primary">
                    {reportTotals.passedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-error/20 bg-error-container/55 p-3">
                  <p className="text-[11px] text-error">Rejected</p>
                  <p className="mt-1 font-display text-lg font-bold text-error">
                    {reportTotals.rejectedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-warning/25 bg-warning-container/55 p-3">
                  <p className="text-[11px] text-warning">Under Review</p>
                  <p className="mt-1 font-display text-lg font-bold text-warning">
                    {reportTotals.pendingReviewCount}
                  </p>
                </div>
                <div className="rounded-xl border border-outline-subtle bg-surface p-3">
                  <p className="text-[11px] text-secondary">Rejection Rate</p>
                  <p className="mt-1 font-display text-lg font-bold text-error">
                    {reportTotals.rejectionRate}%
                  </p>
                </div>
              </div>

              {reportRecords.length === 0 ? (
                <EmptyState
                  title="No records match this report scope"
                  description="Adjust your selected date range or filters to preview and download real inspection records."
                />
              ) : (
                <>
                  {/* Category & Severity Distribution inside Report */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-outline-subtle bg-surface p-4">
                      <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                        Defect Category Distribution
                      </h3>
                      {reportAnalytics.defectCategories.length === 0 ? (
                        <p className="mt-2 text-xs text-secondary">No defects in filtered range.</p>
                      ) : (
                        <ul className="mt-2.5 space-y-1.5 text-xs">
                          {reportAnalytics.defectCategories.map((c) => (
                            <li key={c.defect_type} className="flex justify-between">
                              <span className="capitalize text-inverse-surface">{c.defect_type}</span>
                              <span className="font-mono font-semibold text-primary">
                                {c.count} ({c.percentage}%)
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-xl border border-outline-subtle bg-surface p-4">
                      <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                        Severity Distribution
                      </h3>
                      <ul className="mt-2.5 space-y-1.5 text-xs">
                        {reportAnalytics.severityDistribution.map((s) => (
                          <li key={s.severity} className="flex justify-between">
                            <span className="capitalize text-inverse-surface">{s.severity}</span>
                            <span className="font-mono font-semibold text-inverse-surface">
                              {s.count} defects
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Product-Wise Summary Table inside Report */}
                  <div className="overflow-x-auto rounded-xl border border-outline-subtle">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface-container/60 text-secondary">
                        <tr>
                          <th className="px-3 py-2 font-medium">Unit ID</th>
                          <th className="px-3 py-2 font-medium">Product</th>
                          <th className="px-3 py-2 font-medium">Timestamp</th>
                          <th className="px-3 py-2 font-medium">Score</th>
                          <th className="px-3 py-2 font-medium">Decision</th>
                          <th className="px-3 py-2 font-medium">Review</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-subtle">
                        {reportRecords.map((rec) => (
                          <tr key={rec.inspection_id} className="bg-surface-card">
                            <td className="px-3 py-2 font-mono font-semibold text-inverse-surface">
                              {rec.serial_number ??
                                rec.product_code ??
                                rec.inspection_id.slice(0, 10)}
                            </td>
                            <td className="px-3 py-2 text-secondary">
                              {rec.product_name ?? 'Unclassified'}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-secondary">
                              {formatLocalTimestamp(rec.completed_at ?? rec.created_at)}
                            </td>
                            <td className="px-3 py-2 font-mono font-semibold">
                              {rec.quality_score !== null && rec.quality_score !== undefined
                                ? `${rec.quality_score}/100`
                                : 'N/A'}
                            </td>
                            <td className="px-3 py-2">
                              <DecisionBadge decision={rec.decision} />
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] capitalize text-secondary">
                              {rec.review_state ?? 'pending'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </Card>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deletingUnit)}
        title="Delete Inspection Record?"
        description="Removing this product inspection record recalculates Overview KPIs, Quality Control totals, Analytics charts, and PDF exports."
        confirmLabel="Confirm Delete"
        destructive
        onConfirm={async () => {
          if (!deletingUnit) return;
          const { removedStorageUri } = deleteWorkspaceInspection(
            user?.user_id,
            usingDemo,
            deletingUnit.inspection_id,
          );
          if (removedStorageUri) {
            await deleteReferenceBlob(removedStorageUri);
          }
          notify({
            variant: 'info',
            title: 'Inspection record deleted',
            description: `Removed ${deletingUnit.serial_number ?? deletingUnit.inspection_id}.`,
          });
          setDeletingUnit(null);
          setWorkspaceVersion((v) => v + 1);
        }}
        onCancel={() => setDeletingUnit(null)}
      />
    </AppShell>
  );
}
