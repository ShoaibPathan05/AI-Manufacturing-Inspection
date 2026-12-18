import { Download, ExternalLink, FileCheck2, FileText, Loader2, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DefectOverlay, ScoreBreakdown } from '@/components/inspection';
import { AppShell } from '@/components/layout';
import {
  Button,
  Card,
  DecisionBadge,
  DemoDataBanner,
  EmptyState,
  StatCard,
} from '@/components/ui';
import {
  useBatches,
  useDashboardOverview,
  useDefectAnalytics,
  useInspectionDetail,
  useInspections,
  useProducts,
  useRequestReport,
} from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useToast } from '@/hooks/useToast';
import { reportsApi } from '@/lib/api';
import {
  SYNTHETIC_BATCHES,
  SYNTHETIC_DASHBOARD_OVERVIEW,
  SYNTHETIC_DEFECT_ANALYTICS,
  SYNTHETIC_INSPECTIONS,
  SYNTHETIC_PRODUCTS,
} from '@/lib/demo/syntheticData';
import type { Inspection, ReportRecord } from '@/types';

type DefectFilterTab = 'all' | 'crack' | 'scratch' | 'dent';

export function ProductReportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();
  const { demoPreviewEnabled } = useDemoMode();

  const [activeTab, setActiveTab] = useState<DefectFilterTab>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDefectId, setSelectedDefectId] = useState<string | null>(null);
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);
  const [reportProductId, setReportProductId] = useState('');
  const [reportBatchId, setReportBatchId] = useState('');
  const [reportDateFrom, setReportDateFrom] = useState('');
  const [reportDateTo, setReportDateTo] = useState('');
  const [latestReport, setLatestReport] = useState<ReportRecord | null>(null);

  const overviewQuery = useDashboardOverview();
  const analyticsQuery = useDefectAnalytics();
  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const batchesQuery = useBatches({ page: 1, page_size: 50 });
  const inspectionsQuery = useInspections({ page: 1, page_size: 50 });
  const requestReportMutation = useRequestReport();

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

  const allInspections = useMemo<Inspection[]>(() => {
    const source = inspectionsQuery.data?.data ?? (usingDemo ? SYNTHETIC_INSPECTIONS : []);
    return source.filter((item) => item.defects.length > 0 || item.decision !== 'PASS');
  }, [inspectionsQuery.data, usingDemo]);

  const filteredInspections = useMemo(() => {
    return allInspections.filter((item) => {
      const matchesTab =
        activeTab === 'all' ||
        item.defects.some((d) => d.defect_type.toLowerCase().includes(activeTab));

      const q = searchTerm.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (item.serial_number ?? '').toLowerCase().includes(q) ||
        item.inspection_id.toLowerCase().includes(q) ||
        item.defects.some((d) => d.defect_type.toLowerCase().includes(q));

      return matchesTab && matchesSearch;
    });
  }, [allInspections, activeTab, searchTerm]);

  const requestedId = searchParams.get('inspectionId');
  const selectedFromList =
    filteredInspections.find((item) => item.inspection_id === requestedId) ??
    allInspections.find((item) => item.inspection_id === requestedId) ??
    filteredInspections[0] ??
    null;

  const detailQuery = useInspectionDetail(
    !isBackendOffline && selectedFromList ? selectedFromList.inspection_id : undefined,
  );
  const selectedInspection = detailQuery.data?.data ?? selectedFromList;

  useEffect(() => {
    setSelectedDefectId(null);
  }, [selectedInspection?.inspection_id]);

  const overview =
    overviewQuery.data?.data ?? (usingDemo ? SYNTHETIC_DASHBOARD_OVERVIEW : null);
  const analytics =
    analyticsQuery.data?.data ?? (usingDemo ? SYNTHETIC_DEFECT_ANALYTICS : null);

  const topDefect = useMemo(() => {
    const categories = analytics?.defect_categories ?? [];
    if (categories.length === 0) return null;
    return [...categories].sort((a, b) => b.count - a.count)[0];
  }, [analytics]);

  const pollReportUntilReady = async (reportId: string, label: string) => {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      const statusRes = await reportsApi.getById(reportId);
      setLatestReport(statusRes.data);
      if (statusRes.data.status === 'completed') {
        notify({
          variant: 'success',
          title: 'PDF Report Ready',
          description: statusRes.data.download_url
            ? `Report ready for ${label}.`
            : 'Report completed, waiting for download URL.',
        });
        return statusRes.data;
      }
      if (statusRes.data.status === 'failed') {
        throw new Error(statusRes.data.error_message ?? 'Report generation failed.');
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1000));
    }
    throw new Error('Report generation timed out. Check report status shortly.');
  };

  const handleRequestFilteredReport = async () => {
    if (isBackendOffline) {
      notify({
        variant: 'error',
        title: 'Backend unavailable',
        description: 'Report generation requires POST /api/v1/reports on the live backend.',
      });
      return;
    }

    setIsDownloadingReport(true);
    try {
      const requested = await requestReportMutation.mutateAsync({
        product_id: reportProductId || undefined,
        batch_id: reportBatchId || undefined,
        date_from: reportDateFrom || undefined,
        date_to: reportDateTo || undefined,
      });
      setLatestReport(requested.data);
      await pollReportUntilReady(requested.data.report_id, 'filtered inspection summary');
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

  const handleDownloadReport = async (inspection: Inspection) => {
    if (isBackendOffline) {
      notify({
        variant: 'error',
        title: 'Backend required for PDF export',
        description:
          'Start the FastAPI + ReportLab backend to generate and download PDF inspection reports.',
      });
      return;
    }

    setIsDownloadingReport(true);
    try {
      const requested = await requestReportMutation.mutateAsync({
        inspection_id: inspection.inspection_id,
      });
      setLatestReport(requested.data);
      const completed = await pollReportUntilReady(
        requested.data.report_id,
        inspection.serial_number ?? inspection.inspection_id,
      );
      if (completed.download_url) {
        window.open(completed.download_url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Unable to download report',
        description: err instanceof Error ? err.message : 'Report generation failed.',
      });
    } finally {
      setIsDownloadingReport(false);
    }
  };

  return (
    <AppShell
      title="Product Defect Report"
      breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Product Report' }]}
    >
      <DemoDataBanner
        isBackendOffline={isBackendOffline}
        contextLabel="Defect summary metrics and inspection report details"
      />

      {/* Top 3 KPI Summary Cards */}
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <StatCard
          label="Defective Units (Flagged)"
          value={
            usingDemo
              ? '184 units'
              : overview?.fail_count !== undefined && overview?.fail_count !== null
                ? `${overview.fail_count + (overview.manual_review_count ?? 0)} units`
                : 'Not available'
          }
          tone="warning"
          subtext={
            usingDemo
              ? 'Demo preview: 1.24% of 14,820 scanned'
              : overview?.total_inspections !== undefined && overview?.total_inspections !== null
                ? `${overview.total_inspections.toLocaleString()} total inspected`
                : 'Awaiting API data'
          }
        />
        <StatCard
          label="Monthly Defective Summary (30d)"
          value={
            usingDemo
              ? '4,912 units'
              : overview?.fail_count !== undefined && overview?.fail_count !== null
                ? `${overview.fail_count.toLocaleString()} FAIL`
                : 'Not available'
          }
          tone="warning"
          subtext={usingDemo ? 'Demo preview: 1.18% of 416,200 scanned' : 'Backend aggregate'}
        />
        <StatCard
          label="Most Frequent Defect"
          value={topDefect ? topDefect.defect_type : 'Not available'}
          subtext={
            topDefect && typeof topDefect.count === 'number'
              ? `${topDefect.count.toLocaleString()} occurrences logged`
              : 'No defect logs'
          }
        />
      </div>

      {/* Filtered PDF Report Request & Status Card */}
      <Card className="mb-6 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-inverse-surface">
              Generate Audit PDF Report
            </h2>
            <p className="text-xs text-secondary">
              Filter by product, batch, or date range via{' '}
              <span className="font-mono">POST /api/v1/reports</span>. Download appears only when
              backend returns a URL.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Report product filter"
              value={reportProductId}
              onChange={(e) => setReportProductId(e.target.value)}
              className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface"
            >
              <option value="">All Products</option>
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.product_code}
                </option>
              ))}
            </select>

            <select
              aria-label="Report batch filter"
              value={reportBatchId}
              onChange={(e) => setReportBatchId(e.target.value)}
              className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface"
            >
              <option value="">All Batches</option>
              {batches.map((b) => (
                <option key={b.batch_id} value={b.batch_id}>
                  {b.batch_code}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Report start date"
              value={reportDateFrom}
              onChange={(e) => setReportDateFrom(e.target.value)}
              className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface"
            />
            <input
              type="date"
              aria-label="Report end date"
              value={reportDateTo}
              onChange={(e) => setReportDateTo(e.target.value)}
              className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface"
            />

            <Button
              variant="primary"
              size="sm"
              disabled={isDownloadingReport}
              onClick={handleRequestFilteredReport}
            >
              {isDownloadingReport ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isDownloadingReport ? 'Generating...' : 'Request PDF Report'}</span>
            </Button>
          </div>
        </div>

        {latestReport ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-subtle bg-surface px-3.5 py-2.5 text-xs">
            <span>
              Report <strong className="font-mono">{latestReport.report_id}</strong> · Status:{' '}
              <strong className="capitalize">{latestReport.status}</strong>
            </span>
            {latestReport.status === 'completed' && latestReport.download_url ? (
              <a
                href={latestReport.download_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Ready PDF</span>
              </a>
            ) : null}
          </div>
        ) : null}
      </Card>

      {/* Main 2-Column Defective Products Table + Selected Unit Detail */}
      <div className="grid gap-6 xl:grid-cols-12">
        <Card className="p-5 xl:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-inverse-surface">
              Defective Products
            </h2>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${allInspections.length})` },
                  { id: 'crack', label: 'Cracks' },
                  { id: 'scratch', label: 'Scratches' },
                  { id: 'dent', label: 'Dents' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-pill px-3 py-1 text-xs font-semibold transition-colors ${
                    activeTab === tab.id
                      ? 'bg-inverse-surface text-white'
                      : 'border border-outline-subtle bg-surface text-secondary hover:bg-surface-container'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative mb-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search unit serial, inspection ID, or defect..."
              aria-label="Search defective products"
              className="h-10 w-full rounded-xl border border-outline/25 bg-surface pl-9 pr-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
            />
          </div>

          {filteredInspections.length === 0 ? (
            <EmptyState
              title="No matching defective units"
              description="Try clearing the defect category filter or search query."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-outline-subtle">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-outline-subtle bg-surface-container/50 text-secondary">
                    <th className="px-3.5 py-2.5 font-medium">Unit ID</th>
                    <th className="px-3.5 py-2.5 font-medium">Primary Defect</th>
                    <th className="px-3.5 py-2.5 font-medium">Score</th>
                    <th className="px-3.5 py-2.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {filteredInspections.map((row) => {
                    const isSelected =
                      selectedInspection?.inspection_id === row.inspection_id;
                    const primaryDefectText =
                      row.defects.length > 0
                        ? row.defects.map((d) => d.defect_type).join(' + ')
                        : 'No defects';

                    return (
                      <tr
                        key={row.inspection_id}
                        onClick={() =>
                          setSearchParams({ inspectionId: row.inspection_id }, { replace: true })
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-secondary-container/40'
                            : 'hover:bg-surface-container/40'
                        }`}
                      >
                        <td className="px-3.5 py-3 font-mono font-semibold text-inverse-surface">
                          {row.serial_number ?? row.inspection_id.slice(0, 12)}
                        </td>
                        <td className="px-3.5 py-3 capitalize text-inverse-surface">
                          {primaryDefectText}
                        </td>
                        <td className="px-3.5 py-3 font-mono font-semibold tabular-nums text-tertiary">
                          {row.quality_score !== null && row.quality_score !== undefined
                            ? `${row.quality_score} / 100`
                            : 'N/A'}
                        </td>
                        <td className="px-3.5 py-3 text-right">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDownloadReport(row);
                            }}
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Download</span>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Right: Selected Unit Inspection Panel */}
        <Card className="p-5 xl:col-span-5">
          {!selectedInspection ? (
            <EmptyState
              title="Select a defective product"
              description="Click any unit row on the left to inspect its bounding boxes, severity, and score breakdown."
              icon={<FileText className="h-5 w-5" aria-hidden="true" />}
            />
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-secondary">Selected Unit Inspection</p>
                  <h2 className="font-display text-lg font-bold text-inverse-surface">
                    {selectedInspection.serial_number ??
                      selectedInspection.inspection_id.slice(0, 12)}
                  </h2>
                </div>
                <DecisionBadge decision={selectedInspection.decision} />
              </div>

              <DefectOverlay
                imageUrl={selectedInspection.image_url}
                alt={`Inspection view for ${selectedInspection.serial_number ?? selectedInspection.inspection_id}`}
                defects={selectedInspection.defects}
                selectedDefectId={selectedDefectId}
                onSelectDefect={setSelectedDefectId}
              />

              <ScoreBreakdown
                inspection={selectedInspection}
                selectedDefectId={selectedDefectId}
                onSelectDefect={setSelectedDefectId}
              />

              <div className="grid gap-2.5 sm:grid-cols-2">
                <Link to={`/inspections/${selectedInspection.inspection_id}`}>
                  <Button variant="secondary" size="lg" className="w-full">
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    <span>Result & Human Review</span>
                  </Button>
                </Link>

                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  disabled={isDownloadingReport}
                  onClick={() => handleDownloadReport(selectedInspection)}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isDownloadingReport ? 'Generating PDF Report...' : 'Download Product Report'}
                  </span>
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
