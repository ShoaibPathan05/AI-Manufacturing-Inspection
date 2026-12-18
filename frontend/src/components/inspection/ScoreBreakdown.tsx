import { AlertTriangle } from 'lucide-react';
import { DecisionBadge, SeverityBadge } from '@/components/ui';
import { formatConfidence, formatMetric } from '@/lib/utils/format';
import type { Inspection } from '@/types';

export function ScoreBreakdown({
  inspection,
  selectedDefectId,
  onSelectDefect,
}: {
  inspection: Inspection;
  selectedDefectId?: string | null;
  onSelectDefect?: (defectId: string) => void;
}) {
  const warnings = inspection.model_summary?.warnings ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-container/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <DecisionBadge decision={inspection.decision} />
          {inspection.quality_rule_version ? (
            <span className="font-mono text-[11px] text-secondary">
              Rule {inspection.quality_rule_version}
            </span>
          ) : null}
        </div>
        <div className="text-right">
          <span className="text-[11px] text-secondary">Quality Score</span>
          <p className="font-display text-xl font-bold tabular-nums text-tertiary">
            {inspection.quality_score !== null && inspection.quality_score !== undefined
              ? `${inspection.quality_score} / 100`
              : 'Not available'}
          </p>
        </div>
      </div>

      {warnings.length > 0 ? (
        <div className="rounded-xl border border-warning/25 bg-warning-container/60 px-3 py-2 text-xs text-warning">
          {warnings.map((warn, idx) => (
            <p key={idx} className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{warn}</span>
            </p>
          ))}
        </div>
      ) : null}

      <div>
        <p className="mb-2 text-xs font-semibold text-inverse-surface">
          Detected Defects in This Product
        </p>

        {inspection.defects.length === 0 ? (
          <p className="rounded-xl border border-outline-subtle bg-surface px-3 py-2.5 text-xs text-secondary">
            No defects detected on this unit.
          </p>
        ) : (
          <div className="space-y-2">
            {inspection.defects.map((defect, index) => {
              const isSelected = selectedDefectId === defect.defect_id;
              const breakdownMatch = inspection.score_breakdown?.find(
                (item) => item.defect_id === defect.defect_id,
              );
              const penalty = defect.penalty_points ?? breakdownMatch?.penalty;
              const label =
                defect.source === 'anomaly_model'
                  ? 'Unknown anomaly — human classification required'
                  : breakdownMatch?.label ?? defect.defect_type;

              return (
                <button
                  key={defect.defect_id}
                  type="button"
                  onClick={onSelectDefect ? () => onSelectDefect(defect.defect_id) : undefined}
                  className={`flex w-full items-start justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    isSelected
                      ? 'border-primary bg-secondary-container/40'
                      : 'border-outline-subtle bg-surface hover:bg-surface-container/70'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-secondary">
                        #{index + 1}
                      </span>
                      <span className="text-xs font-semibold capitalize text-inverse-surface">
                        {label}
                      </span>
                      <SeverityBadge severity={defect.severity} />
                    </div>
                    <p className="font-mono text-[11px] text-secondary">
                      {defect.source === 'anomaly_model'
                        ? `Anomaly Score: ${formatMetric(defect.anomaly_score, { decimals: 2 })}`
                        : `Confidence: ${formatConfidence(defect.confidence)}`}{' '}
                      · Area:{' '}
                      {defect.affected_area_mm2 !== null && defect.affected_area_mm2 !== undefined
                        ? `${defect.affected_area_mm2} mm²`
                        : defect.affected_area_px !== null && defect.affected_area_px !== undefined
                          ? `${defect.affected_area_px} px (${formatMetric(
                              defect.affected_area_ratio !== null &&
                                defect.affected_area_ratio !== undefined
                                ? defect.affected_area_ratio * 100
                                : null,
                              { suffix: '%', decimals: 1 },
                            )})`
                          : 'Not available'}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold text-tertiary">
                    {penalty !== null && penalty !== undefined ? `-${penalty} pts` : 'Not available'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
