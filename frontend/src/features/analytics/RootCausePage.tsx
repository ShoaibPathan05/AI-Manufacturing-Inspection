import { Activity, AlertTriangle, Info, Wrench } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  Card,
  DemoDataBanner,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/components/ui';
import { useInspections, useRootCauseAnalysis } from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import { SYNTHETIC_INSPECTIONS, SYNTHETIC_ROOT_CAUSE } from '@/lib/demo/syntheticData';
import { formatMetric } from '@/lib/utils/format';

export function RootCausePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { demoPreviewEnabled } = useDemoMode();

  const inspectionsQuery = useInspections({ page: 1, page_size: 25 });
  const isListOffline = inspectionsQuery.isError;
  const usingDemo = isListOffline && demoPreviewEnabled;

  const inspections = useMemo(
    () => inspectionsQuery.data?.data ?? (usingDemo ? SYNTHETIC_INSPECTIONS : []),
    [inspectionsQuery.data, usingDemo],
  );

  const queryInspectionId = searchParams.get('inspectionId') ?? '';
  const [selectedInspectionId, setSelectedInspectionId] = useState(queryInspectionId);

  useEffect(() => {
    if (queryInspectionId) {
      setSelectedInspectionId(queryInspectionId);
    } else if (!selectedInspectionId && inspections.length > 0) {
      setSelectedInspectionId(inspections[0].inspection_id);
    }
  }, [queryInspectionId, inspections, selectedInspectionId]);

  const rootCauseQuery = useRootCauseAnalysis(selectedInspectionId || undefined);
  const isBackendOffline = rootCauseQuery.isError || isListOffline;

  const analysis =
    rootCauseQuery.data?.data ??
    (rootCauseQuery.isError && demoPreviewEnabled && selectedInspectionId
      ? { ...SYNTHETIC_ROOT_CAUSE, inspection_id: selectedInspectionId }
      : null);

  return (
    <AppShell
      title="Root Cause Analysis"
      breadcrumbs={[
        { label: 'Overview', to: '/dashboard' },
        { label: 'Analytics', to: '/analytics' },
        { label: 'Root Cause Analysis' },
      ]}
    >
      <PageHeader
        title="Possible Contributing Factors"
        description="Ranked statistical associations across production lines, machines, batches, and sensor telemetry."
        actions={
          selectedInspectionId ? (
            <Link to={`/inspections/${selectedInspectionId}`}>
              <Button variant="secondary">View Inspection Detail</Button>
            </Link>
          ) : undefined
        }
      />

      <DemoDataBanner
        isBackendOffline={isBackendOffline}
        contextLabel="Root-cause correlation analysis"
      />

      {/* Explicit Hypothesis / Non-Causation Disclaimer */}
      <div
        role="note"
        className="mb-6 flex items-start gap-2.5 rounded-card border border-primary/20 bg-secondary-container/45 px-4 py-3 text-xs text-primary"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div>
          <span className="font-semibold">Hypothesis & Correlation Notice:</span>{' '}
          {analysis?.disclaimer ??
            'Factors listed here represent possible contributing factors ranked by supporting data. Association is not proof of causation until confirmed by human engineering investigation.'}
        </div>
      </div>

      {/* Inspection Selector */}
      <Card className="mb-6 flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="rc-inspection-select" className="text-xs font-semibold text-secondary">
            Target Inspection:
          </label>
          <select
            id="rc-inspection-select"
            value={selectedInspectionId}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedInspectionId(nextId);
              setSearchParams(nextId ? { inspectionId: nextId } : {}, { replace: true });
            }}
            className="h-10 min-w-[260px] rounded-xl border border-outline/30 bg-surface-card px-3 text-xs font-semibold text-inverse-surface focus:border-primary focus:outline-none"
          >
            <option value="">Select an inspection...</option>
            {inspections.map((insp) => (
              <option key={insp.inspection_id} value={insp.inspection_id}>
                {insp.serial_number ?? insp.inspection_id.slice(0, 12)} —{' '}
                {insp.decision ?? insp.status} ({insp.defects.length} defects)
              </option>
            ))}
          </select>
        </div>

        {analysis ? (
          <span
            className={`rounded-pill px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
              analysis.status === 'ready'
                ? 'bg-secondary-container text-primary'
                : 'bg-warning-container text-warning'
            }`}
          >
            Status: {analysis.status}
          </span>
        ) : null}
      </Card>

      {!selectedInspectionId ? (
        <EmptyState
          title="Select an inspection"
          description="Choose an inspection record above to query possible contributing factors from GET /api/v1/inspections/{id}/root-cause."
          icon={<Activity className="h-5 w-5" aria-hidden="true" />}
        />
      ) : rootCauseQuery.isLoading ? (
        <LoadingSkeleton lines={5} />
      ) : !analysis ? (
        <ErrorState
          title="Root cause endpoint unavailable"
          message={
            rootCauseQuery.error?.message ??
            'GET /api/v1/inspections/{inspection_id}/root-cause could not be reached.'
          }
          onRetry={() => rootCauseQuery.refetch()}
        />
      ) : analysis.status !== 'ready' || analysis.factors.length === 0 ? (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <div className="space-y-2">
              <h2 className="font-display text-base font-semibold text-inverse-surface">
                Insufficient Supporting Sensor or Machine Data
              </h2>
              <p className="text-xs text-secondary">
                The backend returned status <span className="font-mono">{analysis.status}</span>.
                OptiGrade never fabricates machine or sensor readings when telemetry is missing.
              </p>
              {analysis.missing_data && analysis.missing_data.length > 0 ? (
                <div className="pt-1">
                  <p className="text-xs font-semibold text-inverse-surface">Missing Data:</p>
                  <ul className="mt-1 list-inside list-disc space-y-1 text-xs text-secondary">
                    {analysis.missing_data.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {analysis.factors.map((factor, idx) => (
            <Card key={`${factor.factor_type}-${factor.factor_name}-${idx}`} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-pill bg-surface-container px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-secondary">
                      #{idx + 1} · {factor.factor_type}
                    </span>
                    <span className="rounded-pill bg-warning-container px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                      Possible Cause
                    </span>
                  </div>
                  <h3 className="mt-2 font-display text-base font-bold text-inverse-surface">
                    {factor.factor_name}
                  </h3>
                </div>

                <div className="text-right font-mono text-xs">
                  <p className="text-secondary">Strength / Confidence</p>
                  <p className="font-bold text-primary">
                    {factor.confidence_or_strength !== null &&
                    factor.confidence_or_strength !== undefined
                      ? formatMetric(factor.confidence_or_strength * 100, {
                          suffix: '%',
                          decimals: 0,
                        })
                      : 'Not available'}
                  </p>
                </div>
              </div>

              <p className="mt-2 text-xs text-inverse-surface">{factor.explanation}</p>

              <div className="mt-4 grid gap-3 rounded-xl bg-surface p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="text-secondary">Observed vs Baseline</p>
                  <p className="mt-0.5 font-mono font-semibold text-inverse-surface">
                    {factor.observed_value} (base: {factor.baseline_value})
                  </p>
                </div>
                <div>
                  <p className="text-secondary">Time Window</p>
                  <p className="mt-0.5 font-mono text-inverse-surface">{factor.time_window}</p>
                </div>
                <div>
                  <p className="text-secondary">Supporting Inspections</p>
                  <p className="mt-0.5 font-mono text-inverse-surface">
                    {factor.supporting_inspection_count}
                  </p>
                </div>
                <div>
                  <p className="text-secondary">Data Coverage</p>
                  <p className="mt-0.5 font-mono text-inverse-surface">{factor.data_coverage}</p>
                </div>
              </div>

              <div className="mt-3 flex items-center gap-2 text-xs text-primary">
                <Wrench className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  <strong>Recommended Check:</strong> {factor.recommended_check}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </AppShell>
  );
}
