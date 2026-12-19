import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Gauge,
  Layers,
  XCircle,
} from 'lucide-react';
import { useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  Card,
  DataTable,
  DecisionBadge,
  DemoDataBanner,
  ErrorState,
  LoadingSkeleton,
  StatCard,
  type DataTableColumn,
} from '@/components/ui';
import { useAppPath } from '@/hooks/useAppPath';
import { useBatches, useDashboardOverview } from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useWorkspaceFallback } from '@/hooks/useWorkspaceData';
import { useChartReveal, useScopedEntrance } from '@/lib/animations/gsapMotion';
import { formatLocalTimestamp, formatMetric } from '@/lib/utils/format';
import type { Inspection } from '@/types';

const DEFECT_BAR_COLORS = ['#004526', '#9B4500', '#BA1A1A', '#4E6354'];

export function DashboardPage() {
  const navigate = useNavigate();
  const appPath = useAppPath();
  const { demoPreviewEnabled } = useDemoMode();
  const scopeRef = useRef<HTMLDivElement>(null);

  const overviewQuery = useDashboardOverview();
  const batchesQuery = useBatches({ page: 1, page_size: 5 });

  const isBackendOffline = overviewQuery.isError;
  const fallback = useWorkspaceFallback(isBackendOffline);
  const usingDemo = fallback.isDemo && demoPreviewEnabled;

  // Compute offline/demo metrics directly from workspace inspections so Overview
  // always reconciles 1:1 with Production Management -> Products and Quality Control.
  const overview = overviewQuery.data?.data ?? fallback.overview;
  const batches =
    batchesQuery.data?.data ??
    (batchesQuery.isError ? (fallback.workspace?.batches ?? []) : []);

  useScopedEntrance(scopeRef, '.gsap-kpi-card', {
    y: 10,
    duration: 0.34,
    stagger: 0.04,
    dependencies: [Boolean(overview)],
  });

  useChartReveal(scopeRef, '.gsap-dashboard-chart', [
    overview?.total_inspections,
    overview?.defect_distribution.length,
  ]);

  const recentColumns: DataTableColumn<Inspection>[] = [
    {
      key: 'serial',
      header: 'Unit / Inspection',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-inverse-surface">
            {row.serial_number ?? row.inspection_id.slice(0, 8)}
          </p>
          <p className="text-xs text-secondary">{row.product_name ?? row.product_code ?? 'Unit'}</p>
        </div>
      ),
    },
    {
      key: 'decision',
      header: 'Decision',
      render: (row) => <DecisionBadge decision={row.decision} />,
    },
    {
      key: 'score',
      header: 'Quality Score',
      render: (row) => (
        <span className="font-mono text-xs font-semibold tabular-nums text-inverse-surface">
          {row.quality_score !== null && row.quality_score !== undefined
            ? `${row.quality_score} / 100`
            : 'Not available'}
        </span>
      ),
    },
    {
      key: 'defects',
      header: 'Defects',
      render: (row) => (
        <span className="font-mono text-xs text-secondary">
          {(row as { defect_count?: number }).defect_count ?? row.defects?.length ?? 0}
        </span>
      ),
    },
    {
      key: 'created_at',
      header: 'Timestamp',
      render: (row) => (
        <span className="text-xs text-secondary">{formatLocalTimestamp(row.created_at)}</span>
      ),
    },
  ];

  return (
    <AppShell title="Inspection Overview">
      <PageHeader
        title="Production Quality Overview"
        description="Real-time factory inspection metrics, defect breakdown, and active production line status."
        actions={
          <>
            <Link to={appPath('/product-images')}>
              <Button variant="secondary">Reference Images</Button>
            </Link>
            <Link to={appPath('/inspections/continuous')}>
              <Button variant="primary">
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>Continuous Inspection</span>
              </Button>
            </Link>
          </>
        }
      />

      <DemoDataBanner
        isBackendOffline={isBackendOffline}
        contextLabel="Dashboard KPIs, charts, and line summaries"
      />

      {overviewQuery.isLoading ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <LoadingSkeleton key={idx} lines={2} />
            ))}
          </div>
          <LoadingSkeleton lines={6} />
        </div>
      ) : !overview ? (
        <ErrorState
          title="Dashboard overview unavailable"
          message={
            overviewQuery.error?.message ??
            'Backend API did not respond. Enable Demo Preview above or start FastAPI on port 8000.'
          }
          onRetry={() => overviewQuery.refetch()}
        />
      ) : (
        <div ref={scopeRef} className="space-y-6">
          {/* 6 KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div className="gsap-kpi-card">
              <StatCard
                label="Total Inspections"
                value={
                  typeof overview.total_inspections === 'number'
                    ? overview.total_inspections.toLocaleString()
                    : 'Not available'
                }
                subtext={usingDemo ? 'Sample demo count' : 'Workspace total'}
                icon={<ClipboardCheck className="h-4 w-4" aria-hidden="true" />}
              />
            </div>
            <div className="gsap-kpi-card">
              <StatCard
                label="Pass Rate"
                value={formatMetric(overview.pass_rate, { suffix: '%', decimals: 1 })}
                tone="primary"
                subtext={
                  typeof overview.pass_count === 'number'
                    ? `${overview.pass_count.toLocaleString()} passed`
                    : undefined
                }
                icon={<CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />}
              />
            </div>
            <div className="gsap-kpi-card">
              <StatCard
                label="Fail Rate"
                value={formatMetric(overview.fail_rate, { suffix: '%', decimals: 1 })}
                tone="error"
                subtext={
                  typeof overview.fail_count === 'number'
                    ? `${overview.fail_count.toLocaleString()} failed`
                    : undefined
                }
                icon={<XCircle className="h-4 w-4 text-error" aria-hidden="true" />}
              />
            </div>
            <div className="gsap-kpi-card">
              <StatCard
                label="Manual Review"
                value={
                  typeof overview.manual_review_count === 'number'
                    ? overview.manual_review_count.toLocaleString()
                    : 'Not available'
                }
                tone="warning"
                subtext="Pending verification"
                icon={<AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />}
              />
            </div>
            <div className="gsap-kpi-card">
              <StatCard
                label="Average Quality Score"
                value={formatMetric(overview.average_quality_score, { suffix: ' / 100', decimals: 1 })}
                tone="primary"
                subtext="Rule-engine baseline"
                icon={<Gauge className="h-4 w-4" aria-hidden="true" />}
              />
            </div>
            <div className="gsap-kpi-card">
              <StatCard
                label="Defect Rate"
                value={formatMetric(overview.defect_rate, { suffix: '%', decimals: 1 })}
                tone="error"
                subtext="Units with ≥ 1 defect"
                icon={<Activity className="h-4 w-4" aria-hidden="true" />}
              />
            </div>
          </div>

          {/* Recharts: Inspection Activity & Defect Distribution */}
          <div className="grid gap-6 lg:grid-cols-5">
            <Card className="gsap-dashboard-chart min-w-0 p-5 lg:col-span-3">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-inverse-surface">
                    Inspection Activity Trend
                  </h2>
                  <p className="text-xs text-secondary">
                    Daily breakdown of PASS, MANUAL_REVIEW, and FAIL verdicts
                  </p>
                </div>
                {usingDemo ? (
                  <span className="rounded-pill bg-warning-container px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                    Demo Data
                  </span>
                ) : null}
              </div>

              {overview.batch_trend && overview.batch_trend.length > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={overview.batch_trend}
                      margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(112, 121, 113, 0.2)" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#4E6354' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#4E6354' }} />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '12px',
                          borderColor: 'rgba(112, 121, 113, 0.25)',
                          backgroundColor: '#FFFFFF',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="pass_count" name="PASS" stackId="a" fill="#004526" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="manual_review_count" name="MANUAL_REVIEW" stackId="a" fill="#9B4500" />
                      <Bar dataKey="fail_count" name="FAIL" stackId="a" fill="#BA1A1A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-12 text-center text-xs text-secondary">
                  Inspection trend data not available yet.
                </p>
              )}
            </Card>

            <Card className="gsap-dashboard-chart min-w-0 p-5 lg:col-span-2">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-inverse-surface">
                    Defect Distribution
                  </h2>
                  <p className="text-xs text-secondary">Flagged defect categories</p>
                </div>
              </div>

              {overview.defect_distribution.length > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={overview.defect_distribution}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(112, 121, 113, 0.2)" />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#4E6354' }} />
                      <YAxis
                        type="category"
                        dataKey="defect_type"
                        width={110}
                        tick={{ fontSize: 11, fill: '#2E312E' }}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '12px',
                          borderColor: 'rgba(112, 121, 113, 0.25)',
                          backgroundColor: '#FFFFFF',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="count" name="Count" radius={[0, 6, 6, 0]}>
                        {overview.defect_distribution.map((entry, idx) => (
                          <Cell
                            key={entry.defect_type}
                            fill={DEFECT_BAR_COLORS[idx % DEFECT_BAR_COLORS.length]}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-12 text-center text-xs text-secondary">
                  No defect distribution records yet.
                </p>
              )}
            </Card>
          </div>

          {/* Recent Inspections + Batch Quality & Line/Camera Status */}
          <div className="grid gap-6 xl:grid-cols-3">
            <div className="space-y-3 xl:col-span-2">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Recent Inspections
                </h2>
                <Link to={appPath('/quality-control')} className="text-xs font-semibold text-primary hover:underline">
                  View all history →
                </Link>
              </div>
              <DataTable
                columns={recentColumns}
                rows={overview.recent_inspections}
                rowKey={(row) => row.inspection_id}
                onRowClick={(row) =>
                  navigate(appPath(`/inspections/${encodeURIComponent(row.inspection_id)}`))
                }
                emptyTitle="No inspections recorded yet"
                emptyDescription="Inspect a unit on Continuous Inspection to see results here."
              />
            </div>

            <div className="space-y-6">
              {/* Line & Camera Status */}
              <Card className="p-5">
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Production Line & Camera Status
                </h2>
                <div className="mt-3 space-y-2.5">
                  {overview.line_summaries && overview.line_summaries.length > 0 ? (
                    overview.line_summaries.map((line) => {
                      const isActive = line.status === 'active';
                      return (
                        <div
                          key={line.line_id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-outline-subtle bg-surface p-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-inverse-surface">
                              {line.line_name}
                            </p>
                            <p className="truncate font-mono text-[11px] text-secondary">
                              {line.camera_name ?? line.camera_id ?? 'No camera assigned'}
                            </p>
                          </div>
                          <div className="text-right">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                                isActive
                                  ? 'bg-secondary-container text-primary'
                                  : 'bg-surface-container text-secondary'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  isActive ? 'bg-primary' : 'bg-outline'
                                }`}
                                aria-hidden="true"
                              />
                              {line.status}
                            </span>
                            <p className="mt-1 font-mono text-[11px] text-secondary">
                              {line.throughput_per_min !== null &&
                              line.throughput_per_min !== undefined
                                ? `${line.throughput_per_min} units/min`
                                : 'Not available'}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-xs text-secondary">
                      No production line telemetry configured.
                    </p>
                  )}
                </div>
              </Card>

              {/* Batch Quality Overview (Internal data summary — standalone Batches page removed) */}
              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-inverse-surface">
                    Batch Quality Overview
                  </h2>
                  <Link to={appPath('/analytics')} className="text-xs font-semibold text-primary hover:underline">
                    View Trends →
                  </Link>
                </div>
                <div className="mt-3 space-y-2.5">
                  {batches.length > 0 ? (
                    batches.map((batch) => (
                      <div
                        key={batch.batch_id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-outline-subtle bg-surface p-3"
                      >
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate font-mono text-xs font-semibold text-inverse-surface">
                            <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                            <span>{batch.batch_code}</span>
                          </p>
                          <p className="truncate text-[11px] text-secondary">
                            {batch.product_name ?? batch.product_code ?? batch.product_id}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="rounded-pill bg-surface-container px-2 py-0.5 text-[11px] font-medium capitalize text-inverse-surface">
                            {batch.status}
                          </span>
                          <p className="mt-1 font-mono text-[11px] text-secondary">
                            {batch.planned_quantity
                              ? `Target ${batch.planned_quantity.toLocaleString()}`
                              : 'Qty N/A'}
                          </p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-secondary">No batches available.</p>
                  )}
                </div>
              </Card>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
