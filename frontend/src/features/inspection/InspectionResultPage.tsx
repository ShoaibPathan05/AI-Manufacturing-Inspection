import { ArrowLeft, Cpu, Download, Layers, Package } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DefectOverlay, ScoreBreakdown } from '@/components/inspection';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  Card,
  DecisionBadge,
  DemoDataBanner,
  ErrorState,
  LoadingSkeleton,
  SeverityBadge,
} from '@/components/ui';
import { useInspectionDetail, useRequestReport } from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useToast } from '@/hooks/useToast';
import { reportsApi } from '@/lib/api';
import { SYNTHETIC_INSPECTIONS } from '@/lib/demo/syntheticData';
import { formatConfidence, formatLocalTimestamp, formatMetric } from '@/lib/utils/format';
import { HumanReviewPanel } from './HumanReviewPanel';

export function InspectionResultPage() {
  const { inspectionId } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { demoPreviewEnabled } = useDemoMode();

  const detailQuery = useInspectionDetail(inspectionId);
  const requestReportMutation = useRequestReport();

  const [selectedDefectId, setSelectedDefectId] = useState<string | null>(null);
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);

  const isBackendOffline = detailQuery.isError;
  const usingDemo = isBackendOffline && demoPreviewEnabled;

  const inspection = useMemo(() => {
    if (detailQuery.data?.data) return detailQuery.data.data;
    if (usingDemo) {
      return SYNTHETIC_INSPECTIONS.find((item) => item.inspection_id === inspectionId) ?? null;
    }
    return null;
  }, [detailQuery.data, usingDemo, inspectionId]);

  const handleDownloadReport = async () => {
    if (!inspection) return;
    if (isBackendOffline) {
      notify({
        variant: 'info',
        title: 'Backend required for PDF report',
        description: 'Start the FastAPI backend to generate downloadable PDF inspection reports.',
      });
      return;
    }

    setIsDownloadingReport(true);
    try {
      const requested = await requestReportMutation.mutateAsync({
        inspection_id: inspection.inspection_id,
      });
      const reportId = requested.data.report_id;

      for (let attempt = 0; attempt < 15; attempt += 1) {
        const statusRes = await reportsApi.getById(reportId);
        if (statusRes.data.status === 'completed' && statusRes.data.download_url) {
          window.open(statusRes.data.download_url, '_blank', 'noopener,noreferrer');
          notify({ variant: 'success', title: 'PDF Report Ready' });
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
        title: 'Report generation failed',
        description: err instanceof Error ? err.message : 'Unable to generate report.',
      });
    } finally {
      setIsDownloadingReport(false);
    }
  };

  return (
    <AppShell
      title={
        inspection
          ? `Inspection ${inspection.serial_number ?? inspection.inspection_id.slice(0, 8)}`
          : 'Inspection Result'
      }
      breadcrumbs={[
        { label: 'Overview', to: '/dashboard' },
        { label: 'Inspections', to: '/inspections/new' },
        { label: inspection?.serial_number ?? inspectionId?.slice(0, 8) ?? 'Result' },
      ]}
    >
      <DemoDataBanner
        isBackendOffline={isBackendOffline}
        contextLabel="Inspection result details and bounding-box preview"
      />

      {detailQuery.isLoading ? (
        <LoadingSkeleton lines={8} />
      ) : !inspection ? (
        <ErrorState
          title="Inspection record not found"
          message={
            detailQuery.error?.message ??
            'The requested inspection could not be retrieved from the backend.'
          }
          onRetry={() => detailQuery.refetch()}
        />
      ) : (
        <div className="space-y-6">
          <PageHeader
            title={`Unit ${inspection.serial_number ?? inspection.inspection_id.slice(0, 12)}`}
            description={`Inspection ID: ${inspection.inspection_id} · Status: ${inspection.status}`}
            actions={
              <>
                <Button variant="ghost" onClick={() => navigate(-1)}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back</span>
                </Button>
                <Button
                  variant="secondary"
                  disabled={isDownloadingReport}
                  onClick={handleDownloadReport}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{isDownloadingReport ? 'Generating...' : 'Download Report'}</span>
                </Button>
                <Link to="/inspections/new">
                  <Button variant="primary">Inspect Another Unit</Button>
                </Link>
              </>
            }
          />

          {/* Top Context Strip */}
          <Card className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <p className="text-xs text-secondary">Final Decision</p>
              <div className="mt-1.5">
                <DecisionBadge decision={inspection.decision} />
              </div>
            </div>

            <div>
              <p className="text-xs text-secondary">Quality Score</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums text-inverse-surface">
                {inspection.quality_score !== null && inspection.quality_score !== undefined
                  ? `${inspection.quality_score} / 100`
                  : 'Not available'}
              </p>
            </div>

            <div>
              <p className="text-xs text-secondary">Review Status</p>
              <p className="mt-1.5 inline-flex rounded-pill border border-outline/20 bg-surface-container px-2.5 py-0.5 font-mono text-xs font-semibold capitalize text-inverse-surface">
                {inspection.review_state ?? 'pending'}
              </p>
            </div>

            <div>
              <p className="text-xs text-secondary">Product Profile</p>
              <Link
                to={`/products/${inspection.product_id}`}
                className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
              >
                <Package className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {inspection.product_name ??
                    inspection.product_code ??
                    inspection.product_id.slice(0, 8)}
                </span>
              </Link>
            </div>

            <div>
              <p className="text-xs text-secondary">Batch</p>
              {inspection.batch_id ? (
                <Link
                  to={`/batches/${inspection.batch_id}`}
                  className="mt-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-primary hover:underline"
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{inspection.batch_code ?? inspection.batch_id.slice(0, 8)}</span>
                </Link>
              ) : (
                <p className="mt-1 text-xs text-secondary">No batch linked</p>
              )}
            </div>

            <div>
              <p className="text-xs text-secondary">Inspected Timestamp</p>
              <p className="mt-1 text-xs font-medium text-inverse-surface">
                {formatLocalTimestamp(inspection.completed_at ?? inspection.created_at)}
              </p>
              <p className="mt-0.5 font-mono text-[11px] capitalize text-secondary">
                Status: {inspection.status}
              </p>
            </div>
          </Card>

          {/* Visual Inspection Overlay + Why Passed/Failed Score Breakdown */}
          <div className="grid gap-6 xl:grid-cols-12">
            <Card className="p-5 xl:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Visual Inspection & Defect Localization
                </h2>
                {inspection.model_summary ? (
                  <span className="inline-flex items-center gap-1.5 rounded-pill bg-surface-container px-2.5 py-0.5 font-mono text-[11px] text-secondary">
                    <Cpu className="h-3 w-3" aria-hidden="true" />
                    {inspection.model_summary.model_name} ({inspection.model_summary.model_version})
                  </span>
                ) : null}
              </div>

              <DefectOverlay
                imageUrl={inspection.image_url}
                heatmapUrl={inspection.heatmap_url}
                alt={`Inspection image for ${inspection.serial_number ?? inspection.inspection_id}`}
                defects={inspection.defects}
                selectedDefectId={selectedDefectId}
                onSelectDefect={setSelectedDefectId}
                enableZoom
                aspectClassName="aspect-[16/10]"
              />
            </Card>

            <Card className="p-5 xl:col-span-5">
              <h2 className="mb-3 font-display text-base font-semibold text-inverse-surface">
                Quality Grade Explanation ({inspection.defects.length}{' '}
                {inspection.defects.length === 1 ? 'Defect' : 'Defects'})
              </h2>
              <ScoreBreakdown
                inspection={inspection}
                selectedDefectId={selectedDefectId}
                onSelectDefect={setSelectedDefectId}
              />
            </Card>
          </div>

          {/* Detailed Defect Inventory Table */}
          <Card className="overflow-hidden p-5">
            <h2 className="mb-3 font-display text-base font-semibold text-inverse-surface">
              Defect Breakdown & Coordinates
            </h2>

            {inspection.defects.length === 0 ? (
              <p className="rounded-xl border border-outline-subtle bg-surface px-4 py-3 text-xs text-secondary">
                Zero defects detected. No penalty points were deducted from the baseline score.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-outline-subtle">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-outline-subtle bg-surface-container/50 text-secondary">
                      <th className="px-3.5 py-2.5 font-medium">#</th>
                      <th className="px-3.5 py-2.5 font-medium">Defect Type</th>
                      <th className="px-3.5 py-2.5 font-medium">Origin</th>
                      <th className="px-3.5 py-2.5 font-medium">Severity</th>
                      <th className="px-3.5 py-2.5 font-medium">Confidence / Anomaly</th>
                      <th className="px-3.5 py-2.5 font-medium">Affected Area</th>
                      <th className="px-3.5 py-2.5 font-medium">Location (Normalized 0..1)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-subtle">
                    {inspection.defects.map((defect, idx) => {
                      const isSelected = selectedDefectId === defect.defect_id;
                      return (
                        <tr
                          key={defect.defect_id}
                          onClick={() => setSelectedDefectId(defect.defect_id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-secondary-container/40'
                              : 'hover:bg-surface-container/40'
                          }`}
                        >
                          <td className="px-3.5 py-3 font-mono font-semibold text-secondary">
                            {idx + 1}
                          </td>
                          <td className="px-3.5 py-3 font-semibold capitalize text-inverse-surface">
                            {defect.source === 'anomaly_model'
                              ? 'Unknown anomaly — human classification required'
                              : defect.defect_type}
                          </td>
                          <td className="px-3.5 py-3 font-mono text-secondary">{defect.source}</td>
                          <td className="px-3.5 py-3">
                            <SeverityBadge severity={defect.severity} />
                          </td>
                          <td className="px-3.5 py-3 font-mono text-inverse-surface">
                            {defect.confidence !== null
                              ? `Conf: ${formatConfidence(defect.confidence)}`
                              : defect.anomaly_score !== null
                                ? `Anomaly: ${formatMetric(defect.anomaly_score, { decimals: 2 })}`
                                : 'Not available'}
                          </td>
                          <td className="px-3.5 py-3 font-mono text-secondary">
                            {defect.affected_area_mm2 !== null
                              ? `${defect.affected_area_mm2} mm²`
                              : defect.affected_area_px !== null
                                ? `${defect.affected_area_px} px (${formatMetric(
                                    defect.affected_area_ratio !== null
                                      ? defect.affected_area_ratio * 100
                                      : null,
                                    { suffix: '%', decimals: 1 },
                                  )})`
                                : 'Not available'}
                          </td>
                          <td className="px-3.5 py-3 font-mono text-[11px] text-secondary">
                            {defect.bbox
                              ? `x:${defect.bbox.x.toFixed(2)} y:${defect.bbox.y.toFixed(2)} w:${defect.bbox.width.toFixed(2)} h:${defect.bbox.height.toFixed(2)}`
                              : 'Not available'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Human Review Interface */}
          <HumanReviewPanel
            inspection={inspection}
            selectedDefectId={selectedDefectId}
            isBackendOffline={isBackendOffline}
            onReviewSubmitted={() => detailQuery.refetch()}
          />
        </div>
      )}
    </AppShell>
  );
}
