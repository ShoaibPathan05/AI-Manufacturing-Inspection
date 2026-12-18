import { AlertTriangle, BarChart3, Info, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Button,
  Card,
  DemoDataBanner,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingSkeleton,
} from '@/components/ui';
import {
  useDefectAnalytics,
  usePredictiveQuality,
  useProducts,
} from '@/hooks/useApiQueries';
import { useDemoMode } from '@/hooks/useDemoMode';
import {
  SYNTHETIC_DEFECT_ANALYTICS,
  SYNTHETIC_PREDICTIVE_QUALITY,
  SYNTHETIC_PRODUCTS,
} from '@/lib/demo/syntheticData';
import { formatLocalTimestamp, formatMetric } from '@/lib/utils/format';

const SEVERITY_COLORS: Record<string, string> = {
  low: '#004526',
  medium: '#9B4500',
  high: '#701F00',
  critical: '#BA1A1A',
};

export function AnalyticsPage() {
  const { demoPreviewEnabled } = useDemoMode();
  const [productId, setProductId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const defectAnalyticsQuery = useDefectAnalytics({
    product_id: productId || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
  });
  const predictiveQuery = usePredictiveQuality({
    product_id: productId || undefined,
  });

  const isBackendOffline = defectAnalyticsQuery.isError;
  const usingDemo = isBackendOffline && demoPreviewEnabled;

  const products = useMemo(
    () =>
      productsQuery.data?.data ??
      (productsQuery.isError && demoPreviewEnabled ? SYNTHETIC_PRODUCTS : []),
    [productsQuery.data, productsQuery.isError, demoPreviewEnabled],
  );

  const analytics =
    defectAnalyticsQuery.data?.data ?? (usingDemo ? SYNTHETIC_DEFECT_ANALYTICS : null);
  const predictive =
    predictiveQuery.data?.data ??
    (predictiveQuery.isError && demoPreviewEnabled ? SYNTHETIC_PREDICTIVE_QUALITY : null);

  return (
    <AppShell
      title="Quality Analytics"
      breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Analytics' }]}
    >
      <PageHeader
        title="Defect Trends & Predictive Quality"
        description="Analyze defect categories, severity distributions, batch comparisons, and predictive quality signals."
        actions={
          <Link to="/analytics/root-cause">
            <Button variant="secondary">Root Cause Analysis →</Button>
          </Link>
        }
      />

      <DemoDataBanner
        isBackendOffline={isBackendOffline}
        contextLabel="Defect analytics & predictive quality panel"
      />

      <FilterBar className="mb-6">
        <select
          aria-label="Filter analytics by product"
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
          className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        >
          <option value="">All Product Profiles</option>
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
          aria-label="Start date"
          className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="End date"
          className="h-9 rounded-xl border border-outline/25 bg-surface px-2.5 text-xs text-inverse-surface focus:border-primary focus:outline-none"
        />
      </FilterBar>

      {defectAnalyticsQuery.isLoading ? (
        <LoadingSkeleton lines={6} />
      ) : !analytics ? (
        <ErrorState
          title="Analytics unavailable"
          message={defectAnalyticsQuery.error?.message ?? 'Backend analytics endpoint unavailable.'}
          onRetry={() => defectAnalyticsQuery.refetch()}
        />
      ) : (
        <div className="space-y-6">
          {/* Trend & Category Charts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="min-w-0 p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-semibold text-inverse-surface">
                    Defect & Pass-Rate Trend
                  </h2>
                  <p className="text-xs text-secondary">
                    Daily defect counts vs. quality pass rate (%)
                  </p>
                </div>
                <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
              </div>

              {analytics.defect_trends.length === 0 ? (
                <EmptyState
                  title="No trend data yet"
                  description="Trend charts populate once inspections are recorded across multiple dates."
                />
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={analytics.defect_trends}
                      margin={{ top: 8, right: 12, left: -10, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(112, 121, 113, 0.2)" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#4E6354' }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#4E6354' }} />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        domain={[0, 100]}
                        tick={{ fontSize: 11, fill: '#004526' }}
                      />
                      <Tooltip />
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="total_defects"
                        name="Defects"
                        stroke="#BA1A1A"
                        strokeWidth={2}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="pass_rate"
                        name="Pass Rate %"
                        stroke="#004526"
                        strokeWidth={2}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card className="min-w-0 p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-semibold text-inverse-surface">
                    Severity Distribution
                  </h2>
                  <p className="text-xs text-secondary">Breakdown across low/medium/high/critical</p>
                </div>
                <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
              </div>

              {analytics.severity_distribution.length === 0 ? (
                <EmptyState
                  title="No severity records"
                  description="Severity distribution appears after defects are logged."
                />
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analytics.severity_distribution}
                      margin={{ top: 8, right: 12, left: -10, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(112, 121, 113, 0.2)" />
                      <XAxis dataKey="severity" tick={{ fontSize: 11, fill: '#4E6354' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#4E6354' }} />
                      <Tooltip />
                      <Bar dataKey="count" name="Count" radius={[6, 6, 0, 0]}>
                        {analytics.severity_distribution.map((item) => (
                          <Cell
                            key={item.severity}
                            fill={SEVERITY_COLORS[item.severity] ?? '#4E6354'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          {/* Defect Categories & Batch Comparison */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="min-w-0 p-5">
              <h2 className="mb-3 font-display text-base font-semibold text-inverse-surface">
                Common Defect Categories
              </h2>
              {analytics.defect_categories.length === 0 ? (
                <p className="text-xs text-secondary">No defect categories recorded.</p>
              ) : (
                <div className="space-y-2.5">
                  {analytics.defect_categories.map((cat) => (
                    <div
                      key={cat.defect_type}
                      className="flex items-center justify-between rounded-xl border border-outline-subtle bg-surface px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-semibold capitalize text-inverse-surface">
                        {cat.defect_type}
                      </span>
                      <span className="font-mono text-secondary">
                        {cat.count.toLocaleString()}{' '}
                        {cat.percentage !== null && cat.percentage !== undefined
                          ? `(${cat.percentage.toFixed(1)}%)`
                          : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="min-w-0 p-5">
              <h2 className="mb-3 font-display text-base font-semibold text-inverse-surface">
                Batch Comparisons
              </h2>
              {!analytics.batch_comparisons || analytics.batch_comparisons.length === 0 ? (
                <p className="text-xs text-secondary">
                  Batch comparison metrics are not available yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {analytics.batch_comparisons.map((batch) => (
                    <div
                      key={batch.batch_code}
                      className="flex items-center justify-between rounded-xl border border-outline-subtle bg-surface px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-mono font-semibold text-inverse-surface">
                        {batch.batch_code}
                      </span>
                      <span className="font-mono text-secondary">
                        Defect rate: {formatMetric(batch.defect_rate, { suffix: '%', decimals: 1 })}{' '}
                        · Avg score:{' '}
                        {formatMetric(batch.average_score, { suffix: '/100', decimals: 1 })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Predictive Quality Intelligence */}
          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
              <div>
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Predictive Quality Intelligence
                </h2>
                <p className="text-xs text-secondary">
                  Forecast signals from historical batches and sensor telemetry. Warning signal
                  only — never triggers automated line stops.
                </p>
              </div>
              {predictive ? (
                <span
                  className={`rounded-pill px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                    predictive.status === 'ready'
                      ? 'bg-secondary-container text-primary'
                      : 'bg-warning-container text-warning'
                  }`}
                >
                  {predictive.status === 'ready' ? 'Forecast Ready' : 'Not enough data'}
                </span>
              ) : null}
            </div>

            {predictiveQuery.isLoading ? (
              <LoadingSkeleton lines={3} />
            ) : !predictive ? (
              <ErrorState
                title="Predictive quality endpoint unavailable"
                message={
                  predictiveQuery.error?.message ??
                  'GET /api/v1/analytics/predictive-quality could not be reached.'
                }
                onRetry={() => predictiveQuery.refetch()}
              />
            ) : predictive.status !== 'ready' ? (
              <div className="flex items-start gap-3 rounded-xl border border-warning/25 bg-warning-container/50 p-4 text-xs text-inverse-surface">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-warning">Not enough data</p>
                  <p className="mt-1 text-secondary">
                    {predictive.message ??
                      'Historical batch and sensor data is insufficient to produce a statistically valid quality forecast.'}
                  </p>
                  <p className="mt-1.5 font-mono text-[11px] text-secondary">
                    Samples observed: {predictive.sample_count ?? 'Not available'} · Model:{' '}
                    {predictive.model_version ?? 'Not available'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                    <p className="text-xs text-secondary">Forecast Window</p>
                    <p className="mt-1 font-display text-lg font-bold text-inverse-surface">
                      {predictive.forecast_window ?? 'Not available'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                    <p className="text-xs text-secondary">Risk Level</p>
                    <p className="mt-1 font-display text-lg font-bold capitalize text-warning">
                      {predictive.risk_level ?? 'Not available'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                    <p className="text-xs text-secondary">Predicted Defect Rate</p>
                    <p className="mt-1 font-display text-lg font-bold tabular-nums text-inverse-surface">
                      {formatMetric(predictive.predicted_defect_rate, {
                        suffix: '%',
                        decimals: 2,
                      })}
                    </p>
                  </div>
                  <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                    <p className="text-xs text-secondary">Sample Count & Uncertainty</p>
                    <p className="mt-1 font-mono text-xs font-semibold text-inverse-surface">
                      {predictive.sample_count !== null
                        ? `${predictive.sample_count} samples`
                        : 'Not available'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-secondary">
                      {predictive.uncertainty ?? 'Uncertainty not reported'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-[11px] text-secondary">
                  <span className="inline-flex items-center gap-1">
                    <Info className="h-3.5 w-3.5" aria-hidden="true" />
                    Range: {predictive.training_data_range ?? 'Not available'}
                  </span>
                  <span>Model: {predictive.model_version ?? 'Not available'}</span>
                  <span>Generated: {formatLocalTimestamp(predictive.generated_at)}</span>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
    </AppShell>
  );
}
