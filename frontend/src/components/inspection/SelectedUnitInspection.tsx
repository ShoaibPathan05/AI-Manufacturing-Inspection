import {
  AlertTriangle,
  ClipboardCheck,
  Download,
  ExternalLink,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, DecisionBadge, SeverityBadge } from '@/components/ui';
import { HumanReviewPanel } from '@/features/inspection/HumanReviewPanel';
import { useAppPath } from '@/hooks/useAppPath';
import { useScopedEntrance } from '@/lib/animations/gsapMotion';
import { formatConfidence, formatLocalTimestamp } from '@/lib/utils/format';
import type { Inspection } from '@/types';
import { DefectOverlay } from './DefectOverlay';

export interface SelectedUnitInspectionProps {
  inspection: Inspection;
  isBackendOffline: boolean;
  isDownloadingReport?: boolean;
  onDownloadReport: (inspection: Inspection) => void;
  onReviewSubmitted?: () => void;
  defaultReviewExpanded?: boolean;
  compactHeader?: boolean;
}

export function SelectedUnitInspection({
  inspection,
  isBackendOffline,
  isDownloadingReport = false,
  onDownloadReport,
  onReviewSubmitted,
  defaultReviewExpanded = true,
  compactHeader = false,
}: SelectedUnitInspectionProps) {
  const appPath = useAppPath();
  const detailScopeRef = useRef<HTMLDivElement>(null);

  const [selectedDefectId, setSelectedDefectId] = useState<string | null>(null);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [showReviewPanel, setShowReviewPanel] = useState(defaultReviewExpanded);

  useEffect(() => {
    setSelectedDefectId(null);
    setSelectedImageIdx(0);
  }, [inspection.inspection_id]);

  useScopedEntrance(detailScopeRef, '.gsap-defect-card', {
    y: 8,
    duration: 0.28,
    stagger: 0.04,
    dependencies: [inspection.inspection_id],
  });

  const images = useMemo(() => inspection.images ?? [], [inspection.images]);
  const activeImage = images[selectedImageIdx] ?? null;
  const displayedImageUrl = activeImage?.image_url ?? inspection.image_url;
  const displayedDefects = activeImage ? activeImage.defects : inspection.defects;

  const productLabel =
    inspection.serial_number ??
    inspection.product_code ??
    inspection.product_name ??
    inspection.inspection_id.slice(0, 12);

  const scoreValue =
    inspection.quality_score !== null && inspection.quality_score !== undefined
      ? inspection.quality_score
      : null;

  const scoreToneClass =
    inspection.decision === 'PASS'
      ? 'text-[#004926]'
      : inspection.decision === 'MANUAL_REVIEW'
        ? 'text-[#984500]'
        : 'text-[#BA1A1A]';

  const scoreBarClass =
    inspection.decision === 'PASS'
      ? 'bg-[#004926]'
      : inspection.decision === 'MANUAL_REVIEW'
        ? 'bg-[#984500]'
        : 'bg-[#BA1A1A]';

  const reviewState = inspection.review_state ?? 'pending';

  return (
    <div ref={detailScopeRef} className="space-y-4">
      <Card className="overflow-hidden border border-outline-subtle bg-surface-card p-5">
        {/* Reference 2 Header: Selected Unit Inspection · Product ID · PASS/FAIL/REVIEW · Defect count */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-outline-subtle pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-secondary">
                Selected Unit Inspection
              </span>
              {inspection.is_demo ? (
                <span className="rounded-pill border border-warning/30 bg-warning-container px-2 py-0.5 font-mono text-[10px] font-semibold text-warning">
                  Demo Sample
                </span>
              ) : null}
              <span className="rounded-pill border border-outline-subtle bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-secondary">
                {inspection.defects.length} {inspection.defects.length === 1 ? 'defect' : 'defects'}{' '}
                detected
              </span>
            </div>

            <h2
              className={`mt-1 truncate font-display font-bold text-inverse-surface ${
                compactHeader ? 'text-base' : 'text-xl'
              }`}
            >
              {productLabel}
            </h2>

            <p className="mt-0.5 font-mono text-[11px] text-secondary">
              Inspection {inspection.inspection_id.slice(0, 12)} · {inspection.source ?? 'upload'} ·{' '}
              {formatLocalTimestamp(inspection.completed_at ?? inspection.created_at)}
            </p>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <DecisionBadge decision={inspection.decision} />
            <span className="font-mono text-[10px] font-semibold capitalize text-secondary">
              Audit: {reviewState}
            </span>
          </div>
        </div>

        {/* Captured Product Image + Defect Localization + Original Image Toggle */}
        <div className="mt-4 space-y-3">
          <DefectOverlay
            imageUrl={displayedImageUrl}
            heatmapUrl={inspection.heatmap_url}
            alt={`Selected unit ${productLabel}`}
            defects={displayedDefects}
            selectedDefectId={selectedDefectId}
            onSelectDefect={setSelectedDefectId}
            enableZoom
          />

          {images.length > 1 ? (
            <div className="flex flex-wrap gap-2">
              {images.map((img, idx) => (
                <button
                  key={img.image_id}
                  type="button"
                  onClick={() => {
                    setSelectedImageIdx(idx);
                    setSelectedDefectId(null);
                  }}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                    selectedImageIdx === idx
                      ? 'border-primary bg-secondary-container/60 font-semibold text-primary'
                      : 'border-outline-subtle bg-surface text-secondary hover:bg-surface-container'
                  }`}
                >
                  <span className="font-mono text-[11px]">View {idx + 1}</span>
                  <span className="max-w-[120px] truncate">{img.file_name}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Calculated Quality Score Panel */}
        <div className="mt-4 rounded-xl border border-outline-subtle bg-surface-container/65 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-secondary">Calculated Quality Score</p>
              <p className="mt-0.5 text-xs text-secondary">
                {inspection.decision === 'PASS'
                  ? 'Unit meets configured quality threshold and defect tolerance.'
                  : inspection.decision === 'MANUAL_REVIEW'
                    ? 'Held for manual quality engineer disposition before release.'
                    : inspection.decision === 'FAIL'
                      ? 'Rejected due to quality score threshold or critical defect policy.'
                      : 'Inspection pending automated scoring.'}
              </p>
            </div>

            <div className="text-right">
              <span className={`font-display text-2xl font-bold tabular-nums ${scoreToneClass}`}>
                {scoreValue !== null ? `${scoreValue} / 100` : 'Not available'}
              </span>
            </div>
          </div>

          {scoreValue !== null ? (
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white">
              <div
                className={`h-full rounded-full transition-all duration-300 ${scoreBarClass}`}
                style={{ width: `${Math.max(4, Math.min(100, scoreValue))}%` }}
              />
            </div>
          ) : null}

          {inspection.model_summary?.warnings && inspection.model_summary.warnings.length > 0 ? (
            <p className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-warning">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{inspection.model_summary.warnings[0]}</span>
            </p>
          ) : null}
        </div>

        {/* Detected Defects — Individual Numbered Defect Cards */}
        {inspection.angle_coverage && inspection.angle_coverage.length > 0 ? (
          <div className="mt-4 rounded-xl border border-outline-subtle bg-surface p-3.5">
            <p className="mb-2 font-mono text-[11px] font-bold uppercase tracking-wider text-secondary">
              Multi-Angle Inspection Coverage
            </p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {inspection.angle_coverage.map((entry) => (
                <div
                  key={entry.angle}
                  className="flex items-center justify-between gap-2 rounded-lg border border-outline-subtle bg-surface-card px-2.5 py-1.5 text-[11px]"
                >
                  <span className="truncate font-medium text-inverse-surface">{entry.angle}</span>
                  <span
                    className={`shrink-0 rounded-pill px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      entry.status === 'inspected'
                        ? 'bg-secondary-container text-primary'
                        : entry.status === 'pending'
                          ? 'bg-warning-container text-warning'
                          : 'bg-surface-container text-secondary'
                    }`}
                  >
                    {entry.status === 'inspected'
                      ? 'Inspected'
                      : entry.status === 'pending'
                        ? 'Pending'
                        : 'Not Inspected'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="mt-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-inverse-surface">
              Individual Defect Details ({displayedDefects.length})
            </h3>
            {selectedDefectId ? (
              <button
                type="button"
                onClick={() => setSelectedDefectId(null)}
                className="text-xs font-medium text-primary hover:underline"
              >
                Clear selection
              </button>
            ) : null}
          </div>

          {displayedDefects.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-outline-subtle bg-surface px-3.5 py-3 text-xs text-secondary">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>
                {inspection.model_summary?.inference_status === 'backend_unavailable'
                  ? 'No AI inference findings — inference backend was unavailable during capture.'
                  : 'No localized defects recorded for this view.'}
              </span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedDefects.map((defect, idx) => {
                const isDefectSelected = selectedDefectId === defect.defect_id;
                const breakdownMatch = inspection.score_breakdown?.find(
                  (item) => item.defect_id === defect.defect_id,
                );
                const impactPts = defect.penalty_points ?? breakdownMatch?.penalty;
                const defectTitle =
                  defect.source === 'anomaly_model'
                    ? 'Unknown Anomaly'
                    : breakdownMatch?.label ?? defect.defect_type;

                return (
                  <button
                    key={defect.defect_id}
                    type="button"
                    onClick={() => setSelectedDefectId(defect.defect_id)}
                    className={`gsap-defect-card w-full rounded-xl border p-3.5 text-left transition-colors ${
                      isDefectSelected
                        ? 'border-primary bg-secondary-container/45'
                        : 'border-outline-subtle bg-surface hover:bg-surface-container/65'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-container font-mono text-[11px] font-bold text-inverse-surface">
                          #{idx + 1}
                        </span>
                        <span className="truncate font-display text-sm font-semibold capitalize text-inverse-surface">
                          {defectTitle}
                        </span>
                      </div>
                      <SeverityBadge severity={defect.severity} />
                    </div>

                    <dl className="mt-2.5 grid grid-cols-3 gap-3 border-t border-outline-subtle/70 pt-2.5 text-xs">
                      <div>
                        <dt className="text-[11px] text-secondary">
                          {defect.source === 'anomaly_model' ? 'Anomaly Score' : 'Confidence'}
                        </dt>
                        <dd className="font-mono font-semibold text-inverse-surface">
                          {defect.source === 'anomaly_model'
                            ? defect.anomaly_score !== null && defect.anomaly_score !== undefined
                              ? defect.anomaly_score.toFixed(2)
                              : 'Not available'
                            : formatConfidence(defect.confidence)}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-[11px] text-secondary">Defect Area</dt>
                        <dd className="font-mono text-inverse-surface">
                          {defect.affected_area_mm2 !== null &&
                          defect.affected_area_mm2 !== undefined
                            ? `${defect.affected_area_mm2} mm²`
                            : defect.affected_area_px !== null &&
                                defect.affected_area_px !== undefined
                              ? `${defect.affected_area_px} px`
                              : 'Not available'}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-[11px] text-secondary">Quality Impact</dt>
                        <dd className="font-mono font-semibold text-tertiary">
                          {impactPts !== null && impactPts !== undefined
                            ? `-${impactPts} pts`
                            : 'Not calculated'}
                        </dd>
                      </div>
                    </dl>

                    {defect.affected_area_mm2 === null &&
                    defect.affected_area_px !== null &&
                    defect.affected_area_px !== undefined ? (
                      <p className="mt-1.5 text-[11px] text-secondary">
                        physical mm² unavailable — calibration missing
                      </p>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Actions: Result & Human Review + Download Product Report */}
        <div className="mt-5 grid gap-2.5 border-t border-outline-subtle pt-4 sm:grid-cols-2">
          <Button
            variant="secondary"
            size="md"
            className="w-full"
            onClick={() => setShowReviewPanel((prev) => !prev)}
          >
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            <span>Result & Human Review</span>
          </Button>

          <Button
            variant="primary"
            size="md"
            className="w-full"
            disabled={isDownloadingReport}
            onClick={() => onDownloadReport(inspection)}
          >
            {isDownloadingReport ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isDownloadingReport ? 'Generating...' : 'Download Product Report'}</span>
          </Button>
        </div>

        <div className="mt-2.5 flex justify-end">
          <Link
            to={appPath(`/inspections/${inspection.inspection_id}`)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Full Inspection Record</span>
          </Link>
        </div>
      </Card>

      {showReviewPanel ? (
        <HumanReviewPanel
          inspection={inspection}
          selectedDefectId={selectedDefectId}
          isBackendOffline={isBackendOffline}
          onReviewSubmitted={() => {
            onReviewSubmitted?.();
          }}
        />
      ) : null}
    </div>
  );
}
