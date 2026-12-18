import type { Decision, Inspection, Product } from '@/types';

export interface ReconciledInspectionTotals {
  totalInspections: number;
  passedCount: number;
  rejectedCount: number;
  pendingReviewCount: number;
  rejectionRate: number;
  averageQualityScore: number | null;
}

export type ReportRangeMode =
  | 'individual'
  | 'one_day'
  | 'custom_day'
  | 'current_month'
  | 'custom_range';

export interface ReportFilterOptions {
  mode: ReportRangeMode;
  inspectionId?: string;
  productId?: string;
  singleDate?: string; // YYYY-MM-DD in user local timezone
  dateFrom?: string;
  dateTo?: string;
  decision?: Decision | '';
  defectCategory?: string;
  productCategory?: string;
  severity?: string;
}

export interface ProductReconciliationRow {
  product: Product;
  inspectionCount: number;
  passCount: number;
  failCount: number;
  reviewCount: number;
  latestInspection: Inspection | null;
  latestScore: number | null;
  latestDecision: Decision | null;
  defectSummary: string;
}

/**
 * Single source of truth for KPI totals shared across Overview Dashboard,
 * Production Management -> Products, and Quality Control & History.
 */
export function computeReconciledTotals(inspections: Inspection[]): ReconciledInspectionTotals {
  const totalInspections = inspections.length;
  if (totalInspections === 0) {
    return {
      totalInspections: 0,
      passedCount: 0,
      rejectedCount: 0,
      pendingReviewCount: 0,
      rejectionRate: 0,
      averageQualityScore: null,
    };
  }

  let passedCount = 0;
  let rejectedCount = 0;
  let pendingReviewCount = 0;
  let scoreSum = 0;
  let scoreCount = 0;

  for (const item of inspections) {
    if (item.decision === 'PASS') passedCount += 1;
    else if (item.decision === 'FAIL') rejectedCount += 1;
    else if (item.decision === 'MANUAL_REVIEW') pendingReviewCount += 1;

    if (typeof item.quality_score === 'number') {
      scoreSum += item.quality_score;
      scoreCount += 1;
    }
  }

  return {
    totalInspections,
    passedCount,
    rejectedCount,
    pendingReviewCount,
    rejectionRate: Number(((rejectedCount / totalInspections) * 100).toFixed(1)),
    averageQualityScore: scoreCount > 0 ? Number((scoreSum / scoreCount).toFixed(1)) : null,
  };
}

/**
 * Formats a JS Date into local YYYY-MM-DD string using the machine's timezone.
 */
export function toLocalDateKey(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '';
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dy = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

export function resolveReportDateBounds(
  mode: ReportRangeMode,
  singleDate?: string,
  dateFrom?: string,
  dateTo?: string,
): { startDate: string | null; endDate: string | null; label: string } {
  const today = new Date();
  const todayKey = toLocalDateKey(today);

  if (mode === 'one_day') {
    return {
      startDate: todayKey,
      endDate: todayKey,
      label: `One-Day Inspection Report (${todayKey})`,
    };
  }
  if (mode === 'custom_day') {
    const target = singleDate || todayKey;
    return {
      startDate: target,
      endDate: target,
      label: `Single-Day Inspection Report (${target})`,
    };
  }
  if (mode === 'current_month') {
    const monthStart = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
    return {
      startDate: monthStart,
      endDate: todayKey,
      label: `Current Month Report (${monthStart} to ${todayKey})`,
    };
  }
  if (mode === 'custom_range') {
    return {
      startDate: dateFrom || null,
      endDate: dateTo || null,
      label: `Custom Range (${dateFrom || 'Start'} to ${dateTo || 'Present'})`,
    };
  }
  return {
    startDate: null,
    endDate: null,
    label: 'Individual Product Report',
  };
}

/**
 * Filters inspection records strictly within timezone-accurate local day bounds
 * and optional attribute filters without ever adding synthetic rows.
 */
export function filterInspectionsForReport(
  inspections: Inspection[],
  products: Product[],
  options: ReportFilterOptions,
): Inspection[] {
  const bounds = resolveReportDateBounds(
    options.mode,
    options.singleDate,
    options.dateFrom,
    options.dateTo,
  );
  const productCategoryMap = new Map(products.map((p) => [p.product_id, p.category]));

  return inspections.filter((item) => {
    if (options.mode === 'individual') {
      if (options.inspectionId && item.inspection_id !== options.inspectionId) {
        return false;
      }
      if (options.productId && item.product_id !== options.productId) {
        return false;
      }
    } else if (options.productId && item.product_id !== options.productId) {
      return false;
    }

    const localDay = toLocalDateKey(item.completed_at ?? item.created_at);
    if (bounds.startDate && (!localDay || localDay < bounds.startDate)) return false;
    if (bounds.endDate && (!localDay || localDay > bounds.endDate)) return false;

    if (options.decision && item.decision !== options.decision) return false;

    if (options.defectCategory) {
      const cat = options.defectCategory.toLowerCase();
      if (!item.defects.some((d) => d.defect_type.toLowerCase().includes(cat))) {
        return false;
      }
    }

    if (options.severity) {
      if (!item.defects.some((d) => d.severity === options.severity)) {
        return false;
      }
    }

    if (options.productCategory) {
      const matchedCat = productCategoryMap.get(item.product_id) ?? '';
      if (matchedCat !== options.productCategory) return false;
    }

    return true;
  });
}

/**
 * Aggregates inspection statistics once per unique Product Profile without duplicating rows,
 * reconciling per-product counts cleanly with total workspace inspections.
 */
export function reconcileProductsWithInspections(
  products: Product[],
  inspections: Inspection[],
): ProductReconciliationRow[] {
  const sortedInspections = [...inspections].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  return products.map((product) => {
    const matched = sortedInspections.filter(
      (i) =>
        i.product_id === product.product_id ||
        (i.matched_product_id && i.matched_product_id === product.product_id) ||
        (i.product_code && i.product_code === product.product_code),
    );
    const passCount = matched.filter((i) => i.decision === 'PASS').length;
    const failCount = matched.filter((i) => i.decision === 'FAIL').length;
    const reviewCount = matched.filter((i) => i.decision === 'MANUAL_REVIEW').length;
    const latestInspection = matched[0] ?? null;

    const defectSet = new Set<string>();
    for (const insp of matched) {
      for (const d of insp.defects) {
        defectSet.add(d.defect_type);
      }
    }

    return {
      product,
      inspectionCount: matched.length,
      passCount,
      failCount,
      reviewCount,
      latestInspection,
      latestScore: latestInspection?.quality_score ?? null,
      latestDecision: latestInspection?.decision ?? null,
      defectSummary:
        defectSet.size > 0
          ? Array.from(defectSet).slice(0, 3).join(', ')
          : matched.length > 0
            ? 'No defects flagged'
            : 'No inspections yet',
    };
  });
}
