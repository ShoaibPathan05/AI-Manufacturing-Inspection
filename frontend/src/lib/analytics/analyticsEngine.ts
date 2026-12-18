import type { Batch, Inspection, Product, Severity } from '@/types';

export type TimeGranularity = 'daily' | 'weekly' | 'monthly';

export interface TrendBucketPoint {
  period: string;
  total_inspections: number;
  passed: number;
  failed: number;
  manual_review: number;
  total_defects: number;
  pass_rate: number;
  rejection_rate: number;
}

export interface BatchComparisonRow {
  batch_id: string;
  batch_code: string;
  total_inspections: number;
  defect_rate: number;
  rejection_rate: number;
  average_score: number | null;
  most_common_defect: string;
}

export interface StatisticalPrediction {
  sufficient: boolean;
  message: string;
  observedFacts: string[];
  statisticalTrend: string | null;
  modelPrediction: string | null;
  possibleExplanation: string | null;
  sampleCount: number;
  bucketCount: number;
}

export interface DataInsight {
  id: string;
  title: string;
  evidence: string;
  kind: 'observation' | 'comparison';
}

export interface ComputedQualityAnalytics {
  totalInspections: number;
  rejectedUnitsCount: number;
  totalDefectsCount: number;
  trends: TrendBucketPoint[];
  severityDistribution: Array<{ severity: Severity; count: number }>;
  defectCategories: Array<{ defect_type: string; count: number; percentage: number }>;
  batchComparisons: BatchComparisonRow[];
  prediction: StatisticalPrediction;
  insights: DataInsight[];
}

function getBucketKey(isoDate: string, granularity: TimeGranularity): string {
  const datePart = isoDate.slice(0, 10);
  if (granularity === 'monthly') {
    return datePart.slice(0, 7); // YYYY-MM
  }
  if (granularity === 'weekly') {
    const dt = new Date(`${datePart}T00:00:00Z`);
    if (Number.isNaN(dt.getTime())) return datePart;
    const day = dt.getUTCDay();
    const diff = dt.getUTCDate() - day + (day === 0 ? -6 : 1); // Monday start
    dt.setUTCDate(diff);
    return `W/${dt.toISOString().slice(0, 10)}`;
  }
  return datePart; // YYYY-MM-DD
}

export function computeRealQualityAnalytics(params: {
  inspections: Inspection[];
  products: Product[];
  batches: Batch[];
  granularity: TimeGranularity;
  categoryFilter?: string;
  productIdFilter?: string;
  dateFrom?: string;
  dateTo?: string;
}): ComputedQualityAnalytics {
  const {
    inspections,
    products,
    batches,
    granularity,
    categoryFilter,
    productIdFilter,
    dateFrom,
    dateTo,
  } = params;

  const productCategoryMap = new Map<string, string>();
  for (const p of products) {
    productCategoryMap.set(p.product_id, p.category);
  }

  const batchCodeMap = new Map<string, string>();
  for (const b of batches) {
    batchCodeMap.set(b.batch_id, b.batch_code);
  }

  const filtered = inspections.filter((item) => {
    if (productIdFilter && item.product_id !== productIdFilter) return false;
    if (categoryFilter) {
      const cat = productCategoryMap.get(item.product_id);
      if (cat !== categoryFilter) return false;
    }
    const day = item.created_at.slice(0, 10);
    if (dateFrom && day < dateFrom) return false;
    if (dateTo && day > dateTo) return false;
    return true;
  });

  const bucketMap = new Map<
    string,
    { total: number; pass: number; rejected: number; review: number; defects: number }
  >();
  const severityCounts: Record<Severity, number> = {
    low: 0,
    medium: 0,
    high: 0,
    critical: 0,
  };
  const categoryCounts = new Map<string, number>();
  const batchStats = new Map<
    string,
    {
      batch_code: string;
      total: number;
      withDefects: number;
      rejected: number;
      scoreSum: number;
      scoreCount: number;
      defects: Map<string, number>;
    }
  >();

  let rejectedUnitsCount = 0;
  let totalDefectsCount = 0;

  for (const item of filtered) {
    const isRejected = item.decision === 'FAIL' || item.status === 'failed';
    const isPass = item.decision === 'PASS';
    const isReview = item.decision === 'MANUAL_REVIEW';
    if (isRejected) rejectedUnitsCount += 1;

    const bucketKey = getBucketKey(item.created_at, granularity);
    const bucket = bucketMap.get(bucketKey) ?? {
      total: 0,
      pass: 0,
      rejected: 0,
      review: 0,
      defects: 0,
    };
    bucket.total += 1;
    if (isPass) bucket.pass += 1;
    if (isRejected) bucket.rejected += 1;
    if (isReview) bucket.review += 1;
    bucket.defects += item.defects.length;
    bucketMap.set(bucketKey, bucket);

    for (const defect of item.defects) {
      totalDefectsCount += 1;
      severityCounts[defect.severity] += 1;
      const label =
        defect.source === 'anomaly_model' ? 'Unknown anomaly' : defect.defect_type || 'Other';
      categoryCounts.set(label, (categoryCounts.get(label) ?? 0) + 1);
    }

    if (item.batch_id || item.batch_code) {
      const bKey = item.batch_id ?? item.batch_code ?? '';
      const bCode =
        item.batch_code ?? (item.batch_id ? batchCodeMap.get(item.batch_id) : null) ?? bKey;
      const entry = batchStats.get(bKey) ?? {
        batch_code: bCode,
        total: 0,
        withDefects: 0,
        rejected: 0,
        scoreSum: 0,
        scoreCount: 0,
        defects: new Map<string, number>(),
      };
      entry.total += 1;
      if (item.defects.length > 0) entry.withDefects += 1;
      if (isRejected) entry.rejected += 1;
      if (typeof item.quality_score === 'number') {
        entry.scoreSum += item.quality_score;
        entry.scoreCount += 1;
      }
      for (const defect of item.defects) {
        const label =
          defect.source === 'anomaly_model' ? 'Unknown anomaly' : defect.defect_type || 'Other';
        entry.defects.set(label, (entry.defects.get(label) ?? 0) + 1);
      }
      batchStats.set(bKey, entry);
    }
  }

  const trends: TrendBucketPoint[] = Array.from(bucketMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, stats]) => ({
      period,
      total_inspections: stats.total,
      passed: stats.pass,
      failed: stats.rejected,
      manual_review: stats.review,
      total_defects: stats.defects,
      pass_rate: stats.total > 0 ? Number(((stats.pass / stats.total) * 100).toFixed(1)) : 0,
      rejection_rate:
        stats.total > 0 ? Number(((stats.rejected / stats.total) * 100).toFixed(1)) : 0,
    }));

  const severityDistribution: Array<{ severity: Severity; count: number }> = (
    ['low', 'medium', 'high', 'critical'] as const
  ).map((severity) => ({
    severity,
    count: severityCounts[severity],
  }));

  const defectCategories = Array.from(categoryCounts.entries())
    .sort(([, a], [, b]) => b - a)
    .map(([defect_type, count]) => ({
      defect_type,
      count,
      percentage:
        totalDefectsCount > 0 ? Number(((count / totalDefectsCount) * 100).toFixed(1)) : 0,
    }));

  const batchComparisons: BatchComparisonRow[] = Array.from(batchStats.entries()).map(
    ([batch_id, stats]) => {
      const topDefect = Array.from(stats.defects.entries()).sort(([, a], [, b]) => b - a)[0];
      return {
        batch_id,
        batch_code: stats.batch_code,
        total_inspections: stats.total,
        defect_rate: Number(((stats.withDefects / stats.total) * 100).toFixed(1)),
        rejection_rate: Number(((stats.rejected / stats.total) * 100).toFixed(1)),
        average_score:
          stats.scoreCount > 0 ? Number((stats.scoreSum / stats.scoreCount).toFixed(1)) : null,
        most_common_defect: topDefect ? topDefect[0] : 'None',
      };
    },
  );

  // Statistical Trend & Predictive Intelligence (never fabricates accuracy or causal claims)
  let prediction: StatisticalPrediction;
  if (filtered.length < 5 || trends.length < 2) {
    prediction = {
      sufficient: false,
      message: 'Not enough historical data for reliable prediction.',
      observedFacts:
        filtered.length > 0
          ? [
              `Observed ${filtered.length} inspection(s) across ${trends.length} time bucket(s) with ${totalDefectsCount} total defect(s).`,
            ]
          : [],
      statisticalTrend: null,
      modelPrediction: null,
      possibleExplanation: null,
      sampleCount: filtered.length,
      bucketCount: trends.length,
    };
  } else {
    const firstHalf = trends.slice(0, Math.floor(trends.length / 2));
    const secondHalf = trends.slice(Math.floor(trends.length / 2));
    const avgRejectionFirst =
      firstHalf.reduce((s, p) => s + p.rejection_rate, 0) / firstHalf.length;
    const avgRejectionSecond =
      secondHalf.reduce((s, p) => s + p.rejection_rate, 0) / secondHalf.length;
    const deltaRej = Number((avgRejectionSecond - avgRejectionFirst).toFixed(1));

    const trendDir =
      deltaRej > 2
        ? `Rejection rate rose by +${deltaRej} percentage points in recent periods.`
        : deltaRej < -2
          ? `Rejection rate improved by ${Math.abs(deltaRej)} percentage points in recent periods.`
          : 'Rejection rate remained relatively steady across observed periods.';

    const topCategory = defectCategories[0];
    prediction = {
      sufficient: true,
      message: 'Advisory statistical trend computed from recorded inspections.',
      observedFacts: [
        `Recorded ${filtered.length} inspections (${rejectedUnitsCount} rejected units, ${totalDefectsCount} localized defects).`,
        topCategory
          ? `Most frequent defect: ${topCategory.defect_type} (${topCategory.count} occurrences, ${topCategory.percentage}%).`
          : 'No defects recorded in observed inspections.',
      ],
      statisticalTrend: trendDir,
      modelPrediction:
        deltaRej > 2
          ? 'Advisory warning: Near-term rejection risk may remain elevated if current defect rate persists.'
          : 'Advisory signal: Observed quality metrics show no upward rejection spike.',
      possibleExplanation: topCategory
        ? `Correlation observed with ${topCategory.defect_type} findings; verify tooling, handling, and lighting before concluding root cause.`
        : null,
      sampleCount: filtered.length,
      bucketCount: trends.length,
    };
  }

  // Strictly evidence-backed insights (only emitted when supported by actual records)
  const insights: DataInsight[] = [];
  if (defectCategories.length > 0 && filtered.length >= 2) {
    const top = defectCategories[0];
    insights.push({
      id: 'top-defect',
      kind: 'observation',
      title: `Primary defect category: ${top.defect_type}`,
      evidence: `Observed ${top.count} time(s) (${top.percentage}% of ${totalDefectsCount} logged defects across ${filtered.length} inspections).`,
    });
  }
  if (batchComparisons.length >= 2) {
    const sorted = [...batchComparisons].sort((a, b) => b.rejection_rate - a.rejection_rate);
    const highest = sorted[0];
    const lowest = sorted[sorted.length - 1];
    if (highest.rejection_rate > lowest.rejection_rate) {
      insights.push({
        id: 'batch-diff',
        kind: 'comparison',
        title: `Batch ${highest.batch_code} has a higher rejection rate than ${lowest.batch_code}`,
        evidence: `${highest.batch_code}: ${highest.rejection_rate}% rejected (${highest.total_inspections} units) vs ${lowest.batch_code}: ${lowest.rejection_rate}% rejected (${lowest.total_inspections} units).`,
      });
    }
  }
  if (severityCounts.critical > 0) {
    insights.push({
      id: 'critical-count',
      kind: 'observation',
      title: `${severityCounts.critical} critical-severity defect(s) recorded`,
      evidence:
        'Critical defects force unit rejection under standard quality rules and should be verified in Quality Control & History.',
    });
  }

  return {
    totalInspections: filtered.length,
    rejectedUnitsCount,
    totalDefectsCount,
    trends,
    severityDistribution,
    defectCategories,
    batchComparisons,
    prediction,
    insights,
  };
}
