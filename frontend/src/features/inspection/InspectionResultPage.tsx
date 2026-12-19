import {
  ArrowLeft,
  Cpu,
  Download,
  Edit3,
  FileText,
  Images,
  Layers,
  Package,
  Save,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DefectOverlay, ScoreBreakdown } from '@/components/inspection';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  Card,
  ConfirmDialog,
  DecisionBadge,
  DemoDataBanner,
  ErrorState,
  LoadingSkeleton,
  SeverityBadge,
} from '@/components/ui';
import { useAppPath } from '@/hooks/useAppPath';
import { useInspectionDetail, useRequestReport } from '@/hooks/useApiQueries';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useWorkspaceFallback } from '@/hooks/useWorkspaceData';
import { useScopedEntrance } from '@/lib/animations/gsapMotion';
import { reportsApi } from '@/lib/api';
import { deleteReferenceBlob } from '@/lib/storage/referenceImageStore';
import { formatConfidence, formatLocalTimestamp, formatMetric } from '@/lib/utils/format';
import {
  deleteWorkspaceInspection,
  updateWorkspaceInspection,
} from '@/lib/workspace/workspaceStore';
import { HumanReviewPanel } from './HumanReviewPanel';

export function InspectionResultPage() {
  const { inspectionId } = useParams();
  const navigate = useNavigate();
  const appPath = useAppPath();
  const { notify } = useToast();
  const { user, isDemoSession } = useAuth();

  const detailQuery = useInspectionDetail(inspectionId);
  const requestReportMutation = useRequestReport();

  const [selectedDefectId, setSelectedDefectId] = useState<string | null>(null);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [isDownloadingReport, setIsDownloadingReport] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [workspaceVersion, setWorkspaceVersion] = useState(0);

  const [editingMetadata, setEditingMetadata] = useState(false);
  const [manualProductCode, setManualProductCode] = useState('');
  const [manualBatchCode, setManualBatchCode] = useState('');
  const [manualSerial, setManualSerial] = useState('');

  const resultScopeRef = useRef<HTMLDivElement>(null);

  const isBackendOffline = detailQuery.isError;
  const fallback = useWorkspaceFallback(isBackendOffline, workspaceVersion);

  const inspection = useMemo(() => {
    void workspaceVersion;
    if (detailQuery.data?.data) return detailQuery.data.data;
    if (isBackendOffline) {
      return (
        fallback.workspace?.inspections.find((item) => item.inspection_id === inspectionId) ?? null
      );
    }
    return null;
  }, [detailQuery.data, isBackendOffline, fallback.workspace, inspectionId, workspaceVersion]);

  useScopedEntrance(resultScopeRef, '.gsap-result-reveal', {
    y: 10,
    duration: 0.34,
    stagger: 0.05,
    dependencies: [inspection?.inspection_id],
  });

  useEffect(() => {
    setSelectedImageIndex(0);
    setSelectedDefectId(null);
    if (inspection) {
      setManualProductCode(inspection.product_code ?? '');
      setManualBatchCode(inspection.batch_code ?? '');
      setManualSerial(inspection.serial_number ?? '');
    }
  }, [inspection]);

  const multiImages = useMemo(() => inspection?.images ?? [], [inspection]);
  const activeImage = multiImages[selectedImageIndex] ?? null;

  const displayedImageUrl = activeImage?.image_url ?? inspection?.image_url;
  const displayedDefects = activeImage ? (activeImage.defects ?? []) : (inspection?.defects ?? []);
  const imagesProcessed = inspection?.image_count ?? (multiImages.length > 0 ? multiImages.length : 1);

  const handleSaveManualMetadata = () => {
    if (!inspection) return;
    if (!isBackendOffline && !isDemoSession) {
      notify({
        variant: 'info',
        title: 'Metadata correction',
        description:
          'Post-inspection metadata updates apply locally; use backend review endpoints to persist annotations.',
      });
    }

    updateWorkspaceInspection(user?.user_id, isDemoSession || fallback.isDemo, inspection.inspection_id, (prev) => ({
      ...prev,
      product_code: manualProductCode.trim() || null,
      batch_code: manualBatchCode.trim() || null,
      serial_number: manualSerial.trim() || null,
      extracted_metadata: {
        ...(prev.extracted_metadata ?? {
          barcodes: [],
          ocr_snippets: [],
          product_code: { value: null, provenance: 'unavailable' },
          serial_number: { value: null, provenance: 'unavailable' },
          batch_code: { value: null, provenance: 'unavailable' },
        }),
        product_code: {
          value: manualProductCode.trim() || null,
          provenance: manualProductCode.trim() ? 'manual' : 'unavailable',
        },
        batch_code: {
          value: manualBatchCode.trim() || null,
          provenance: manualBatchCode.trim() ? 'manual' : 'unavailable',
        },
        serial_number: {
          value: manualSerial.trim() || null,
          provenance: manualSerial.trim() ? 'manual' : 'unavailable',
        },
      },
    }));

    setWorkspaceVersion((v) => v + 1);
    setEditingMetadata(false);
    notify({
      variant: 'success',
      title: 'Inspection metadata updated',
      description: 'Marked updated identifiers as manually verified.',
    });
  };

  const handleDownloadReport = async () => {
    if (!inspection) return;
    if (isBackendOffline) {
      navigate(
        appPath(
          `/quality-control?tab=reports&inspectionId=${encodeURIComponent(inspection.inspection_id)}`,
        ),
      );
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

  const provenanceBadge = (provenance?: string) => {
    if (!provenance || provenance === 'unavailable') {
      return (
        <span className="ml-1.5 rounded bg-surface-container px-1.5 py-0.5 font-mono text-[10px] text-secondary">
          Unavailable
        </span>
      );
    }
    const label =
      provenance === 'extracted'
        ? 'Extracted'
        : provenance === 'manual'
          ? 'Manual'
          : 'Inferred';
    return (
      <span className="ml-1.5 rounded bg-secondary-container px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
        {label}
      </span>
    );
  };

  return (
    <AppShell
      title={
        inspection
          ? `Inspection ${inspection.serial_number ?? inspection.product_code ?? inspection.inspection_id?.slice(0, 8) ?? ''}`
          : 'Inspection Result'
      }
      breadcrumbs={[
        { label: 'Overview', to: '/dashboard' },
        { label: 'Continuous Inspection', to: '/inspections/continuous' },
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
            'The requested inspection could not be retrieved from the backend or local workspace.'
          }
          onRetry={() => detailQuery.refetch()}
        />
      ) : (
        <div ref={resultScopeRef} className="space-y-6">
          <PageHeader
            title={`Unit ${inspection.serial_number ?? inspection.product_code ?? inspection.inspection_id?.slice(0, 12) ?? ''}`}
            description={`Inspection ID: ${inspection.inspection_id} · Status: ${inspection.status} · Images Processed: ${imagesProcessed}`}
            actions={
              <>
                <Button variant="ghost" onClick={() => navigate(-1)}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back</span>
                </Button>
                <Link
                  to={appPath(
                    `/quality-control?tab=reports&inspectionId=${encodeURIComponent(inspection.inspection_id)}`,
                  )}
                >
                  <Button variant="secondary">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    <span>Open Report</span>
                  </Button>
                </Link>
                <Button
                  variant="secondary"
                  disabled={isDownloadingReport}
                  onClick={handleDownloadReport}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{isDownloadingReport ? 'Generating...' : 'Download Report'}</span>
                </Button>
                <Button
                  variant="ghost"
                  className="text-error hover:bg-error-container/60 hover:text-error"
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Delete</span>
                </Button>
                <Link to={appPath('/inspections/continuous')}>
                  <Button variant="primary">Inspect Another Unit</Button>
                </Link>
              </>
            }
          />

          {/* Top Context Strip */}
          <Card className="gsap-result-reveal grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-6">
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
              <p className="text-xs text-secondary">Images & Defects</p>
              <p className="mt-1 font-mono text-xs font-semibold text-inverse-surface">
                {imagesProcessed} {imagesProcessed === 1 ? 'image' : 'images'} ·{' '}
                {(inspection.defects ?? []).length}{' '}
                {(inspection.defects ?? []).length === 1 ? 'defect' : 'defects'}
              </p>
              {inspection.raw_defect_detections !== undefined &&
              inspection.raw_defect_detections > inspection.defects.length ? (
                <p className="mt-0.5 font-mono text-[10px] text-secondary">
                  Deduplicated from {inspection.raw_defect_detections} view detections
                </p>
              ) : null}
            </div>

            <div>
              <p className="text-xs text-secondary">
                Product ID / Code
                {provenanceBadge(inspection.extracted_metadata?.product_code.provenance)}
              </p>
              {inspection.product_id && inspection.product_id !== 'unavailable' ? (
                <Link
                  to={appPath(`/products/${inspection.product_id}`)}
                  className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  <Package className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {inspection.product_name ??
                      inspection.product_code ??
                      inspection.product_id.slice(0, 8)}
                  </span>
                </Link>
              ) : (
                <p className="mt-1 font-mono text-xs text-secondary">
                  {inspection.product_code ?? 'Unavailable'}
                </p>
              )}
            </div>

            <div>
              <p className="text-xs text-secondary">
                Batch ID
                {provenanceBadge(inspection.extracted_metadata?.batch_code.provenance)}
              </p>
              {inspection.batch_id && inspection.batch_id !== 'unavailable' ? (
                <p className="mt-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-inverse-surface">
                  <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>{inspection.batch_code ?? inspection.batch_id.slice(0, 8)}</span>
                </p>
              ) : (
                <p className="mt-1 font-mono text-xs text-secondary">
                  {inspection.batch_code ?? 'Unavailable'}
                </p>
              )}
            </div>

            <div>
              <p className="text-xs text-secondary">Inspected Timestamp</p>
              <p className="mt-1 text-xs font-medium text-inverse-surface">
                {formatLocalTimestamp(inspection.completed_at ?? inspection.created_at)}
              </p>
              <button
                type="button"
                onClick={() => setEditingMetadata((prev) => !prev)}
                className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
              >
                <Edit3 className="h-3 w-3" aria-hidden="true" />
                <span>{editingMetadata ? 'Close Metadata Editor' : 'Correct Metadata'}</span>
              </button>
            </div>
          </Card>

          {/* Optional Post-Inspection Metadata Correction */}
          {editingMetadata ? (
            <Card className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
                <div>
                  <h2 className="font-display text-sm font-semibold text-inverse-surface">
                    Optional Post-Inspection Metadata Correction
                  </h2>
                  <p className="text-xs text-secondary">
                    Fill or correct product, batch, or serial identifiers if they were obscured in
                    the captured images.
                  </p>
                </div>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <input
                  type="text"
                  placeholder="Product Code (e.g. SKU-409)"
                  value={manualProductCode}
                  onChange={(e) => setManualProductCode(e.target.value)}
                  aria-label="Manual Product Code"
                  className="h-10 rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Batch ID / Code"
                  value={manualBatchCode}
                  onChange={(e) => setManualBatchCode(e.target.value)}
                  aria-label="Manual Batch Code"
                  className="h-10 rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Serial Number"
                  value={manualSerial}
                  onChange={(e) => setManualSerial(e.target.value)}
                  aria-label="Manual Serial Number"
                  className="h-10 rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-xs text-inverse-surface focus:border-primary focus:outline-none"
                />
                <Button variant="primary" size="md" onClick={handleSaveManualMetadata}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>Save Metadata</span>
                </Button>
              </div>
            </Card>
          ) : null}

          {/* Multi-Image Switcher (when multiple images were inspected) */}
          {multiImages.length > 1 ? (
            <Card className="gsap-result-reveal p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="flex items-center gap-2 font-display text-sm font-semibold text-inverse-surface">
                  <Images className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Inspected Views ({multiImages.length} Images)</span>
                </p>
                <span className="font-mono text-xs text-secondary">
                  Viewing #{selectedImageIndex + 1} of {multiImages.length}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {multiImages.map((img, idx) => {
                  const isActive = idx === selectedImageIndex;
                  return (
                    <button
                      key={img.image_id}
                      type="button"
                      onClick={() => {
                        setSelectedImageIndex(idx);
                        setSelectedDefectId(null);
                      }}
                      className={`overflow-hidden rounded-xl border p-1.5 text-left transition-colors ${
                        isActive
                          ? 'border-primary bg-secondary-container/40'
                          : 'border-outline-subtle bg-surface hover:bg-surface-container/60'
                      }`}
                    >
                      <div className="aspect-[4/3] overflow-hidden rounded-lg bg-surface-container">
                        {img.image_url ? (
                          <img
                            src={img.image_url}
                            alt={img.file_name}
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>
                      <p className="mt-1.5 truncate font-mono text-[10px] font-semibold text-inverse-surface">
                        #{idx + 1} · {img.file_name}
                      </p>
                      <p className="font-mono text-[10px] text-secondary">
                        {img.status === 'failed'
                          ? 'Error'
                          : `${img.defects.length} defect(s)`}
                      </p>
                    </button>
                  );
                })}
              </div>
            </Card>
          ) : null}

          {/* Visual Inspection Overlay + Why Passed/Failed Score Breakdown */}
          <div className="gsap-result-reveal grid gap-6 xl:grid-cols-12">
            <Card className="p-5 xl:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Visual Inspection & Defect Localization
                  {activeImage ? ` — ${activeImage.file_name}` : ''}
                </h2>
                {inspection.model_summary ? (
                  <span className="inline-flex items-center gap-1.5 rounded-pill bg-surface-container px-2.5 py-0.5 font-mono text-[11px] text-secondary">
                    <Cpu className="h-3 w-3" aria-hidden="true" />
                    {inspection.model_summary.model_name} ({inspection.model_summary.model_version})
                  </span>
                ) : null}
              </div>

              {activeImage?.status === 'failed' ? (
                <ErrorState
                  title={`Image failed to process: ${activeImage.file_name}`}
                  message={activeImage.error_message ?? 'Unable to decode or analyze this image.'}
                />
              ) : (
                <DefectOverlay
                  imageUrl={displayedImageUrl}
                  heatmapUrl={inspection.heatmap_url}
                  alt={`Inspection image for ${inspection.serial_number ?? inspection.inspection_id}`}
                  defects={displayedDefects}
                  selectedDefectId={selectedDefectId}
                  onSelectDefect={setSelectedDefectId}
                  enableZoom
                  aspectClassName="aspect-[16/10]"
                />
              )}
            </Card>

            <Card className="p-5 xl:col-span-5">
              <h2 className="mb-3 font-display text-base font-semibold text-inverse-surface">
                Quality Grade Explanation ({(inspection.defects ?? []).length}{' '}
                {(inspection.defects ?? []).length === 1 ? 'Defect' : 'Defects'})
              </h2>
              <ScoreBreakdown
                inspection={inspection}
                selectedDefectId={selectedDefectId}
                onSelectDefect={setSelectedDefectId}
              />
            </Card>
          </div>

          {/* Detailed Defect Inventory Table */}
          <Card className="gsap-result-reveal overflow-hidden p-5">
            <h2 className="mb-3 font-display text-base font-semibold text-inverse-surface">
              Defect Breakdown & Coordinates
            </h2>

            {displayedDefects.length === 0 ? (
              <p className="rounded-xl border border-outline-subtle bg-surface px-4 py-3 text-xs text-secondary">
                {inspection.model_summary?.inference_status === 'backend_unavailable'
                  ? 'AI defect inference backend is offline; no automated defect detections were run.'
                  : 'Zero defects detected. No penalty points were deducted from the baseline score.'}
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
                    {displayedDefects.map((defect, idx) => {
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

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete Inspection Record?"
        description="Deleting this product inspection record removes it from local storage and recalculates dependent Overview KPIs, Quality Control totals, Analytics charts, and PDF exports."
        confirmLabel="Confirm Delete"
        destructive
        onConfirm={async () => {
          if (!inspection) return;
          const { removedStorageUri } = deleteWorkspaceInspection(
            user?.user_id,
            isDemoSession || fallback.isDemo,
            inspection.inspection_id,
          );
          if (removedStorageUri) {
            await deleteReferenceBlob(removedStorageUri);
          }
          notify({
            variant: 'info',
            title: 'Inspection record deleted',
            description: `Removed ${inspection.serial_number ?? inspection.inspection_id}.`,
          });
          setConfirmDeleteOpen(false);
          navigate(appPath('/quality-control'), { replace: true });
        }}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </AppShell>
  );
}
