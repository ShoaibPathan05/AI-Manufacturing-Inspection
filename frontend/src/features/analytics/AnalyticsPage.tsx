import {
  Activity,
  AlertTriangle,
  BarChart3,
  Info,
  Lightbulb,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell, PageHeader } from '@/components/layout';
import {
  Card,
  DemoDataBanner,
  EmptyState,
  FilterBar,
  LoadingSkeleton,
} from '@/components/ui';
import {
  useBatches,
  useDefectAnalytics,
  useInspections,
  usePredictiveQuality,
  useProducts,
} from '@/hooks/useApiQueries';
import { useWorkspaceFallback } from '@/hooks/useWorkspaceData';
import {
  useAnimatedCounter,
  useChartReveal,
  useScrollCardReveal,
} from '@/lib/animations/gsapMotion';
import {
  computeRealQualityAnalytics,
  type TimeGranularity,
} from '@/lib/analytics/analyticsEngine';
import { formatLocalTimestamp, formatMetric } from '@/lib/utils/format';

const SEVERITY_COLORS: Record<string, string> = {
  low: '#004926',
  medium: '#984500',
  high: '#7F1F00',
  critical: '#BA1A1A',
};

const TOOLTIP_STYLE = {
  backgroundColor: '#F8FAF5',
  borderColor: 'rgba(112, 121, 113, 0.28)',
  borderRadius: '10px',
  fontSize: '12px',
  color: '#191C1A',
  boxShadow: '0 8px 20px -4px rgba(0, 0, 0, 0.08)',
};

export function AnalyticsPage() {
  const [productId, setProductId] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [granularity, setGranularity] = useState<TimeGranularity>('daily');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const pageScopeRef = useRef<HTMLDivElement>(null);
  const totalCounterRef = useRef<HTMLParagraphElement>(null);
  const defectsCounterRef = useRef<HTMLParagraphElement>(null);
  const rejectedCounterRef = useRef<HTMLParagraphElement>(null);
  const passRateCounterRef = useRef<HTMLParagraphElement>(null);

  const productsQuery = useProducts({ page: 1, page_size: 50 });
  const batchesQuery = useBatches({ page: 1, page_size: 50 });
  const inspectionsQuery = useInspections({
    page: 1,
    page_size: 200,
    product_id: productId || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
  });
  const defectAnalyticsQuery = useDefectAnalytics({
    product_id: productId || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
  });
  const predictiveQuery = usePredictiveQuality({
    product_id: productId || undefined,
  });

  const isBackendOffline = defectAnalyticsQuery.isError || inspectionsQuery.isError;
  const fallback = useWorkspaceFallback(isBackendOffline);
  const usingDemo = fallback.isDemo;

  const products = useMemo(
    () =>
      (productsQuery.data?.data ??
        (productsQuery.isError ? (fallback.workspace?.products ?? []) : [])
      ).filter((p) => !p.archived_at),
    [productsQuery.data, productsQuery.isError, fallback.workspace],
  );

  const batches = useMemo(
    () =>
      batchesQuery.data?.data ??
      (batchesQuery.isError ? (fallback.workspace?.batches ?? []) : []),
    [batchesQuery.data, batchesQuery.isError, fallback.workspace],
  );

  const inspections = useMemo(
    () =>
      inspectionsQuery.data?.data ??
      (inspectionsQuery.isError ? (fallback.workspace?.inspections ?? []) : []),
    [inspectionsQuery.data, inspectionsQuery.isError, fallback.workspace],
  );

  const categories = useMemo(() => {
    const unique = new Set(products.map((p) => p.category).filter(Boolean));
    return Array.from(unique).sort();
  }, [products]);

  const computed = useMemo(
    () =>
      computeRealQualityAnalytics({
        inspections,
        products,
        batches,
        granularity,
        categoryFilter: categoryFilter || undefined,
        productIdFilter: productId || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      }),
    [inspections, products, batches, granularity, categoryFilter, productId, dateFrom, dateTo],
  );

  const backendAnalytics = defectAnalyticsQuery.data?.data;
  const trendsData = useMemo(() => {
    if (computed.trends.length > 0) return computed.trends;
    if (backendAnalytics?.defect_trends && backendAnalytics.defect_trends.length > 0) {
      return backendAnalytics.defect_trends.map((t) => ({
        period: t.date,
        total_inspections: 0,
        passed: 0,
        failed: 0,
        manual_review: 0,
        total_defects: t.total_defects,
        pass_rate: t.pass_rate ?? 0,
        rejection_rate:
          t.pass_rate !== null && t.pass_rate !== undefined
            ? Number((100 - t.pass_rate).toFixed(1))
            : 0,
      }));
    }
    return [];
  }, [computed.trends, backendAnalytics]);

  const severityData = useMemo(() => {
    const hasComputed = computed.severityDistribution.some((s) => s.count > 0);
    if (hasComputed) return computed.severityDistribution;
    if (backendAnalytics?.severity_distribution && backendAnalytics.severity_distribution.length > 0) {
      return backendAnalytics.severity_distribution;
    }
    return [];
  }, [computed.severityDistribution, backendAnalytics]);

  const categoriesData = useMemo(() => {
    if (computed.defectCategories.length > 0) {
      return computed.defectCategories.map((c) => ({
        ...c,
        labelText: `${c.count} (${c.percentage.toFixed(1)}%)`,
      }));
    }
    if (backendAnalytics?.defect_categories && backendAnalytics.defect_categories.length > 0) {
      return backendAnalytics.defect_categories.map((c) => ({
        ...c,
        labelText: `${c.count}${
          c.percentage !== null && c.percentage !== undefined
            ? ` (${c.percentage.toFixed(1)}%)`
            : ''
        }`,
      }));
    }
    return [];
  }, [computed.defectCategories, backendAnalytics]);

  const avgPassRatePct = useMemo(() => {
    if (computed.totalInspections === 0) return 0;
    const passedCount = trendsData.reduce((sum, t) => sum + (t.passed ?? 0), 0);
    if (passedCount > 0) {
      return Number(((passedCount / computed.totalInspections) * 100).toFixed(1));
    }
    const nonZeroRates = trendsData.map((t) => t.pass_rate);
    if (nonZeroRates.length === 0) return 0;
    return Number(
      (nonZeroRates.reduce((acc, v) => acc + v, 0) / nonZeroRates.length).toFixed(1),
    );
  }, [computed.totalInspections, trendsData]);

  const predictiveApi = predictiveQuery.data?.data ?? null;

  useAnimatedCounter(totalCounterRef, computed.totalInspections, { decimals: 0 });
  useAnimatedCounter(defectsCounterRef, computed.totalDefectsCount, { decimals: 0 });
  useAnimatedCounter(rejectedCounterRef, computed.rejectedUnitsCount, { decimals: 0 });
  useAnimatedCounter(passRateCounterRef, avgPassRatePct, { decimals: 1, suffix: '%' });

  useScrollCardReveal(pageScopeRef, '.gsap-analytics-card', [computed.totalInspections]);
  useChartReveal(pageScopeRef, '.gsap-chart-panel', [
    categoryFilter,
    productId,
    granularity,
    dateFrom,
    dateTo,
  ]);

  const hasAnyAnalyticsData =
    trendsData.length > 0 || severityData.length > 0 || categoriesData.length > 0;

  return (
    <AppShell
      title="Defect Trends & Predictive Quality"
      breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Defect Trends & Predictive' }]}
    >
      <div ref={pageScopeRef}>
        <PageHeader
          title="Defect Trends & Predictive Quality"
          description="Analyse defect patterns, quality performance, batch comparisons, and manufacturing trends using actual inspection data."
        />

        <DemoDataBanner
          isBackendOffline={isBackendOffline}
          contextLabel="Quality intelligence charts and batch trends"
        />

        {/* Interactive Workspace Filters */}
        <FilterBar className="mb-6">
          <select
            aria-label="Filter analytics by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 rounded-xl border border-outline/25 bg-surface px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
          >
            <option value="">All Product Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter analytics by product"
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

          <div
            role="group"
            aria-label="Time granularity"
            className="inline-flex rounded-xl border border-outline/25 bg-surface p-0.5"
          >
            {(['daily', 'weekly', 'monthly'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize transition-colors ${
                  granularity === g
                    ? 'bg-primary text-white'
                    : 'text-secondary hover:text-inverse-surface'
                }`}
              >
                {g}
              </button>
            ))}
          </div>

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

        {inspectionsQuery.isLoading && defectAnalyticsQuery.isLoading ? (
          <LoadingSkeleton lines={6} />
        ) : !hasAnyAnalyticsData ? (
          <Card className="p-6">
            <EmptyState
              title="No inspection data available yet"
              description="Defect trends, severity distributions, and batch comparisons compute automatically once product inspections are recorded."
              icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
            />
          </Card>
        ) : (
          <div className="space-y-6">
            {/* Animated Reconciled KPI Strip */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="gsap-analytics-card p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                  Filtered Inspected Units
                </p>
                <p
                  ref={totalCounterRef}
                  className="mt-1 font-display text-2xl font-bold tabular-nums text-inverse-surface"
                >
                  {computed.totalInspections}
                </p>
              </Card>
              <Card className="gsap-analytics-card p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                  Total Localized Defects
                </p>
                <p
                  ref={defectsCounterRef}
                  className="mt-1 font-display text-2xl font-bold tabular-nums text-tertiary"
                >
                  {computed.totalDefectsCount}
                </p>
              </Card>
              <Card className="gsap-analytics-card p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                  Rejected Units (FAIL)
                </p>
                <p
                  ref={rejectedCounterRef}
                  className="mt-1 font-display text-2xl font-bold tabular-nums text-error"
                >
                  {computed.rejectedUnitsCount}
                </p>
              </Card>
              <Card className="gsap-analytics-card p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                  Mean Pass Rate
                </p>
                <p
                  ref={passRateCounterRef}
                  className="mt-1 font-display text-2xl font-bold tabular-nums text-primary"
                >
                  {avgPassRatePct.toFixed(1)}%
                </p>
              </Card>
            </div>

            {/* Row 1: Inspection Activity Trend + Defect/Pass/Rejection Composed Trend */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="gsap-analytics-card gsap-chart-panel min-w-0 p-5">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-inverse-surface">
                      Inspection Activity Trend
                    </h2>
                    <p className="text-xs text-secondary">
                      {usingDemo ? 'DEMO DATA · ' : ''}Stacked {granularity} PASS, MANUAL REVIEW,
                      and FAIL volume
                    </p>
                  </div>
                  <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
                </div>

                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendsData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(112, 121, 113, 0.2)" />
                      <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#4E6354' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#4E6354' }} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        dataKey="passed"
                        name="PASS"
                        stackId="vol"
                        fill="#004926"
                        radius={[0, 0, 0, 0]}
                        animationDuration={500}
                      />
                      <Bar
                        dataKey="manual_review"
                        name="MANUAL REVIEW"
                        stackId="vol"
                        fill="#984500"
                        animationDuration={550}
                      />
                      <Bar
                        dataKey="failed"
                        name="FAIL"
                        stackId="vol"
                        fill="#BA1A1A"
                        radius={[4, 4, 0, 0]}
                        animationDuration={600}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card className="gsap-analytics-card gsap-chart-panel min-w-0 p-5">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-inverse-surface">
                      Defect, Pass Rate &amp; Rejection Trend
                    </h2>
                    <p className="text-xs text-secondary">
                      {usingDemo ? 'DEMO DATA · ' : ''}Total defects vs. pass and rejection rates
                      (%)
                    </p>
                  </div>
                  <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
                </div>

                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={trendsData}
                      margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(112, 121, 113, 0.2)" />
                      <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#4E6354' }} />
                      <YAxis
                        yAxisId="left"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#4E6354' }}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        domain={[0, 100]}
                        tick={{ fontSize: 11, fill: '#004926' }}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        yAxisId="left"
                        dataKey="total_defects"
                        name="Total Defects"
                        fill="#7F1F00"
                        fillOpacity={0.28}
                        radius={[4, 4, 0, 0]}
                        barSize={24}
                        animationDuration={500}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="pass_rate"
                        name="Pass Rate %"
                        stroke="#004926"
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: '#004926' }}
                        animationDuration={650}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="rejection_rate"
                        name="Rejection Rate %"
                        stroke="#BA1A1A"
                        strokeWidth={2}
                        dot={{ r: 3, fill: '#BA1A1A' }}
                        animationDuration={700}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            {/* Row 2: Defect Distribution Horizontal Bar Chart + Severity Distribution */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="gsap-analytics-card gsap-chart-panel min-w-0 p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-inverse-surface">
                      Defect Distribution
                    </h2>
                    <p className="text-xs text-secondary">
                      Frequency &amp; share across defect categories
                    </p>
                  </div>
                  <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
                </div>

                {categoriesData.length === 0 ? (
                  <EmptyState
                    title="No defect categories logged"
                    description="Defect breakdown appears when defects are detected."
                  />
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        layout="vertical"
                        data={categoriesData}
                        margin={{ top: 4, right: 64, left: 24, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          horizontal={false}
                          stroke="rgba(112, 121, 113, 0.2)"
                        />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#4E6354' }} />
                        <YAxis
                          type="category"
                          dataKey="defect_type"
                          width={118}
                          tick={{ fontSize: 11, fill: '#191C1A' }}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Bar
                          dataKey="count"
                          name="Occurrences"
                          fill="#1B5E3A"
                          radius={[0, 6, 6, 0]}
                          barSize={18}
                          animationDuration={550}
                        >
                          <LabelList
                            dataKey="labelText"
                            position="right"
                            style={{ fontSize: 11, fill: '#4E6354', fontWeight: 600 }}
                          />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>

              <Card className="gsap-analytics-card gsap-chart-panel min-w-0 p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-inverse-surface">
                      Severity Distribution (Detected Defects)
                    </h2>
                    <p className="text-xs text-secondary">
                      Defect counts across low, medium, high, and critical (distinct from{' '}
                      {computed.rejectedUnitsCount} rejected product unit(s))
                    </p>
                  </div>
                  <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
                </div>

                {severityData.length === 0 ? (
                  <EmptyState
                    title="No severity records"
                    description="Severity distribution appears after defects are logged."
                  />
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={severityData}
                        margin={{ top: 18, right: 12, left: -10, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(112, 121, 113, 0.2)" />
                        <XAxis dataKey="severity" tick={{ fontSize: 11, fill: '#4E6354' }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#4E6354' }} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Bar dataKey="count" name="Defect Count" radius={[6, 6, 0, 0]} animationDuration={550}>
                          {severityData.map((item) => (
                            <Cell
                              key={item.severity}
                              fill={SEVERITY_COLORS[item.severity] ?? '#4E6354'}
                            />
                          ))}
                          <LabelList
                            dataKey="count"
                            position="top"
                            style={{ fontSize: 11, fill: '#191C1A', fontWeight: 700 }}
                          />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>

            {/* Row 3: Batch Comparisons Table */}
            <Card className="gsap-analytics-card min-w-0 p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-inverse-surface">
                  Batch Comparisons
                </h2>
                <span className="font-mono text-[11px] text-secondary">
                  {computed.batchComparisons.length} Batch(es)
                </span>
              </div>
              {computed.batchComparisons.length === 0 ? (
                <p className="text-xs text-secondary">
                  No production batches with recorded inspections yet.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-outline-subtle">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-outline-subtle bg-surface-container/60 text-secondary">
                        <th className="px-3 py-2.5 font-medium">Batch ID</th>
                        <th className="px-3 py-2.5 font-medium">Total Inspected</th>
                        <th className="px-3 py-2.5 font-medium">Defect Rate</th>
                        <th className="px-3 py-2.5 font-medium">Rejection Rate</th>
                        <th className="px-3 py-2.5 font-medium">Average Quality Score</th>
                        <th className="px-3 py-2.5 font-medium">Most Common Defect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-subtle">
                      {computed.batchComparisons.map((batch) => (
                        <tr key={batch.batch_id} className="hover:bg-surface-container/30">
                          <td className="px-3 py-2.5 font-mono font-semibold text-inverse-surface">
                            {batch.batch_code}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-inverse-surface">
                            {batch.total_inspections}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-warning">
                            {batch.defect_rate}%
                          </td>
                          <td className="px-3 py-2.5 font-mono text-error">
                            {batch.rejection_rate}%
                          </td>
                          <td className="px-3 py-2.5 font-mono font-semibold text-primary">
                            {formatMetric(batch.average_score, { suffix: '/100', decimals: 1 })}
                          </td>
                          <td className="px-3 py-2.5 capitalize text-secondary">
                            {batch.most_common_defect}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Row 4: Predictive Quality Intelligence */}
            <Card className="gsap-analytics-card p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-inverse-surface">
                    Predictive Quality Intelligence
                  </h2>
                  <p className="text-xs text-secondary">
                    Separates observed historical facts, statistical trends, and advisory signals.
                    Never triggers automated line stops or claims correlation as confirmed root
                    cause.
                  </p>
                </div>
                <span
                  className={`rounded-pill px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                    predictiveApi?.status === 'ready' || computed.prediction.sufficient
                      ? 'bg-secondary-container text-primary'
                      : 'bg-warning-container text-warning'
                  }`}
                >
                  {predictiveApi?.status === 'ready'
                    ? 'Backend Forecast Ready'
                    : computed.prediction.sufficient
                      ? 'Statistical Trend Ready'
                      : 'Not enough data'}
                </span>
              </div>

              {predictiveApi && predictiveApi.status === 'ready' ? (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                      <p className="text-xs text-secondary">Forecast Window</p>
                      <p className="mt-1 font-display text-lg font-bold text-inverse-surface">
                        {predictiveApi.forecast_window ?? 'Not available'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                      <p className="text-xs text-secondary">Risk Level</p>
                      <p className="mt-1 font-display text-lg font-bold capitalize text-warning">
                        {predictiveApi.risk_level ?? 'Not available'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                      <p className="text-xs text-secondary">Predicted Defect Rate</p>
                      <p className="mt-1 font-display text-lg font-bold tabular-nums text-inverse-surface">
                        {formatMetric(predictiveApi.predicted_defect_rate, {
                          suffix: '%',
                          decimals: 2,
                        })}
                      </p>
                    </div>
                    <div className="rounded-xl border border-outline-subtle bg-surface p-3.5">
                      <p className="text-xs text-secondary">Sample Count &amp; Uncertainty</p>
                      <p className="mt-1 font-mono text-xs font-semibold text-inverse-surface">
                        {predictiveApi.sample_count !== null
                          ? `${predictiveApi.sample_count} samples`
                          : 'Not available'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-secondary">
                        {predictiveApi.uncertainty ?? 'Uncertainty not reported'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-secondary">
                    <span className="inline-flex items-center gap-1">
                      <Info className="h-3.5 w-3.5" aria-hidden="true" />
                      Range: {predictiveApi.training_data_range ?? 'Not available'}
                    </span>
                    <span>Model: {predictiveApi.model_version ?? 'Not available'}</span>
                    <span>Generated: {formatLocalTimestamp(predictiveApi.generated_at)}</span>
                  </div>
                </div>
              ) : predictiveApi && predictiveApi.status === 'insufficient_data' ? (
                <div className="flex items-start gap-3 rounded-xl border border-warning/25 bg-warning-container/50 p-4 text-xs text-inverse-surface">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-warning">Not enough data</p>
                    <p className="mt-1 text-secondary">
                      {predictiveApi.message ??
                        'Not enough historical data for reliable prediction.'}
                    </p>
                    <p className="mt-1.5 font-mono text-[11px] text-secondary">
                      Samples observed: {predictiveApi.sample_count ?? 'Not available'} · Model:{' '}
                      {predictiveApi.model_version ?? 'Not available'}
                    </p>
                  </div>
                </div>
              ) : !computed.prediction.sufficient ? (
                <div className="flex items-start gap-3 rounded-xl border border-warning/25 bg-warning-container/50 p-4 text-xs text-inverse-surface">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-warning">
                      Not enough historical data for reliable prediction.
                    </p>
                    <p className="mt-1 text-secondary">
                      At least 5 recorded inspections across 2 or more time periods are required
                      to estimate directional quality trends.
                    </p>
                    <p className="mt-1.5 font-mono text-[11px] text-secondary">
                      Observed: {computed.prediction.sampleCount} inspection(s) across{' '}
                      {computed.prediction.bucketCount} period(s)
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="rounded-xl border border-outline-subtle bg-surface p-4 text-xs">
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                      Observed Historical Facts
                    </p>
                    <ul className="mt-2 space-y-1.5 text-secondary">
                      {computed.prediction.observedFacts.map((fact) => (
                        <li key={fact}>• {fact}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-outline-subtle bg-surface p-4 text-xs">
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-warning">
                      Statistical Trend &amp; Advisory
                    </p>
                    <p className="mt-2 font-medium text-inverse-surface">
                      {computed.prediction.statisticalTrend}
                    </p>
                    <p className="mt-1.5 text-secondary">{computed.prediction.modelPrediction}</p>
                  </div>

                  <div className="rounded-xl border border-outline-subtle bg-surface p-4 text-xs">
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-secondary">
                      Possible Explanation (Non-Causal)
                    </p>
                    <p className="mt-2 text-secondary">
                      {computed.prediction.possibleExplanation ??
                        'No specific category correlation detected.'}
                    </p>
                  </div>
                </div>
              )}
            </Card>

            {/* Row 5: Observed Quality Insights */}
            {computed.insights.length > 0 ? (
              <Card className="gsap-analytics-card p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Lightbulb className="h-4 w-4 text-primary" aria-hidden="true" />
                  <h2 className="font-display text-base font-semibold text-inverse-surface">
                    Observed Quality Insights
                  </h2>
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  {computed.insights.map((insight) => (
                    <div
                      key={insight.id}
                      className="rounded-xl border border-outline-subtle bg-surface p-3.5 text-xs"
                    >
                      <p className="font-semibold text-inverse-surface">{insight.title}</p>
                      <p className="mt-1 text-secondary">{insight.evidence}</p>
                    </div>
                  ))}
                </div>
              </Card>
            ) : null}
          </div>
        )}
      </div>
    </AppShell>
  );
}
