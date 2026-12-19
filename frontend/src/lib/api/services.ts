import type {
  ApiEnvelope,
  Batch,
  CreateBatchPayload,
  CreateInspectionPayload,
  CreateProductPayload,
  DashboardOverview,
  DefectAnalytics,
  FamilyReadinessRecord,
  HealthStatus,
  Inspection,
  InspectionAccepted,
  InspectionListFilters,
  ModelsOverviewRecord,
  PredictiveQuality,
  Product,
  ProductReferenceImage,
  QualityRules,
  ReportRecord,
  ReportRequestPayload,
  ReviewSubmission,
  RootCauseAnalysis,
  Severity,
  TrackedProductRecord,
  UpdateBatchPayload,
  UpdateProductPayload,
  VideoInspectionDetail,
  VideoInspectionSummary,
  VideoReportRecord,
  VideoStartResult,
  VideoUploadResult,
} from '@/types';
import { apiRequest, resolveMediaUrl } from './client';
import { ENDPOINTS } from './endpoints';

function normalizeProduct(raw: Product): Product {
  return {
    ...raw,
    reference_images: raw.reference_images?.map((img) => ({
      ...img,
      image_url: resolveMediaUrl(img.image_url) ?? img.image_url,
    })),
  };
}

function normalizeInspection(raw: Inspection): Inspection {
  const defects = Array.isArray(raw.defects)
    ? raw.defects.map((d) => ({
        ...d,
        evidence_image_url: resolveMediaUrl(d.evidence_image_url),
        heatmap_url: resolveMediaUrl(d.heatmap_url),
      }))
    : [];
  const firstHeatmap = defects.find((d) => d.heatmap_url)?.heatmap_url ?? null;
  return {
    ...raw,
    defects,
    defect_count:
      typeof (raw as Inspection & { defect_count?: number }).defect_count === 'number'
        ? (raw as Inspection & { defect_count?: number }).defect_count
        : defects.length,
    image_url: resolveMediaUrl(raw.image_url) ?? raw.image_url ?? '',
    heatmap_url: resolveMediaUrl(raw.heatmap_url) ?? firstHeatmap,
    images: raw.images?.map((img) => ({
      ...img,
      image_url: resolveMediaUrl(img.image_url) ?? img.image_url,
    })),
  };
}

function normalizeTrackedProduct(raw: TrackedProductRecord): TrackedProductRecord {
  return {
    ...raw,
    crop_image_url: resolveMediaUrl(raw.crop_image_url),
    annotated_image_url: resolveMediaUrl(raw.annotated_image_url),
    heatmap_image_url: resolveMediaUrl(raw.heatmap_image_url),
  };
}

function normalizeDateBoundary(dateStr: string | undefined, endOfDay: boolean): string | null {
  if (!dateStr || !dateStr.trim()) return null;
  const trimmed = dateStr.trim();
  if (trimmed.includes('T')) return trimmed;
  return `${trimmed}T${endOfDay ? '23:59:59Z' : '00:00:00Z'}`;
}

function normalizeQualityRulesEnvelope(rawBody: Record<string, unknown>): QualityRules {
  const nested =
    rawBody.rules && typeof rawBody.rules === 'object'
      ? (rawBody.rules as Record<string, unknown>)
      : rawBody;
  const passMin = Number(nested.pass_min_score ?? 90);
  const manualMin = Number(nested.manual_review_min_score ?? 70);
  return {
    version: String(rawBody.version ?? nested.version ?? '1.0.0'),
    pass_min_score: passMin,
    manual_review_min_score: manualMin,
    fail_max_score: Math.max(0, manualMin - 1),
    critical_defect_forces_fail: Boolean(
      nested.fail_on_critical_defect ?? nested.critical_defect_forces_fail ?? true,
    ),
    unresolved_anomaly_forces_review: Boolean(
      nested.manual_review_on_unknown_anomaly ?? nested.unresolved_anomaly_forces_review ?? true,
    ),
    severity_penalties: (nested.severity_penalties as Record<Severity, number>) ?? {
      low: 5,
      medium: 15,
      high: 30,
      critical: 100,
    },
    critical_defect_types: Array.isArray(nested.critical_defect_types)
      ? (nested.critical_defect_types as string[])
      : undefined,
    updated_at:
      typeof rawBody.active_from === 'string'
        ? rawBody.active_from
        : typeof nested.updated_at === 'string'
          ? nested.updated_at
          : undefined,
    updated_by:
      typeof rawBody.created_by === 'string' ? rawBody.created_by : null,
  };
}

export const healthApi = {
  get: (signal?: AbortSignal): Promise<ApiEnvelope<HealthStatus>> =>
    apiRequest<HealthStatus>(ENDPOINTS.health, { method: 'GET', signal, timeoutMs: 5_000 }),
};

export const dashboardApi = {
  getOverview: async (signal?: AbortSignal): Promise<ApiEnvelope<DashboardOverview>> => {
    const res = await apiRequest<Record<string, unknown>>(ENDPOINTS.dashboardOverview, {
      method: 'GET',
      signal,
    });
    const raw = res.data ?? {};
    const kpis =
      raw.kpis && typeof raw.kpis === 'object' ? (raw.kpis as Record<string, unknown>) : raw;

    const recentRaw = Array.isArray(raw.recent_inspections)
      ? (raw.recent_inspections as Array<Record<string, unknown>>)
      : [];
    const recent_inspections: Inspection[] = recentRaw.map((row) =>
      normalizeInspection(row as unknown as Inspection),
    );

    const batchTrendRaw = Array.isArray(raw.batch_trend)
      ? (raw.batch_trend as Array<Record<string, unknown>>)
      : [];
    const batch_trend = batchTrendRaw.map((b) => {
      if ('pass_count' in b) {
        return b as NonNullable<DashboardOverview['batch_trend']>[number];
      }
      const total = Number(b.total_inspections ?? 0);
      const passRate = Number(b.pass_rate ?? 0);
      const passCount = total > 0 ? Math.round((passRate / 100) * total) : 0;
      const failCount = Math.max(0, total - passCount);
      return {
        date: String(b.batch_code ?? b.date ?? 'Batch'),
        pass_count: passCount,
        fail_count: failCount,
        manual_review_count: 0,
      };
    });

    const lineSummaryObj =
      raw.line_camera_summary && typeof raw.line_camera_summary === 'object'
        ? (raw.line_camera_summary as Record<string, unknown>)
        : null;
    const lineItemsRaw = Array.isArray(raw.line_summaries)
      ? (raw.line_summaries as Array<Record<string, unknown>>)
      : Array.isArray(lineSummaryObj?.lines)
        ? (lineSummaryObj.lines as Array<Record<string, unknown>>)
        : [];
    const line_summaries = lineItemsRaw.map((l) => ({
      line_id: String(l.production_line_id ?? l.line_id ?? ''),
      line_name: String(l.line_name ?? 'Production Line'),
      camera_id: l.camera_id ? String(l.camera_id) : null,
      camera_name:
        typeof l.camera_name === 'string'
          ? l.camera_name
          : typeof l.inspection_count === 'number'
            ? `${l.inspection_count} inspections`
            : 'Camera telemetry',
      status:
        typeof l.status === 'string' ? l.status : l.active ? 'active' : 'offline',
      throughput_per_min:
        typeof l.throughput_per_min === 'number' ? l.throughput_per_min : null,
    }));

    return {
      ...res,
      data: {
        total_inspections: Number(kpis.total_inspections ?? 0),
        pass_count: typeof kpis.pass_count === 'number' ? kpis.pass_count : 0,
        fail_count: typeof kpis.fail_count === 'number' ? kpis.fail_count : 0,
        manual_review_count: Number(kpis.manual_review_count ?? 0),
        pass_rate: typeof kpis.pass_rate === 'number' ? kpis.pass_rate : null,
        fail_rate: typeof kpis.fail_rate === 'number' ? kpis.fail_rate : null,
        defect_rate: typeof kpis.defect_rate === 'number' ? kpis.defect_rate : null,
        average_quality_score:
          typeof kpis.average_quality_score === 'number' ? kpis.average_quality_score : null,
        recent_inspections,
        defect_distribution: Array.isArray(raw.defect_distribution)
          ? (raw.defect_distribution as DashboardOverview['defect_distribution'])
          : [],
        batch_trend,
        line_summaries,
      },
    };
  },
};

export const productsApi = {
  list: async (params?: { page?: number; page_size?: number; search?: string; active?: boolean }) => {
    const res = await apiRequest<Product[]>(ENDPOINTS.products, { method: 'GET', query: params });
    return { ...res, data: (res.data ?? []).map(normalizeProduct) };
  },

  getById: async (productId: string) => {
    const res = await apiRequest<Product>(ENDPOINTS.productDetail(productId), { method: 'GET' });
    return { ...res, data: normalizeProduct(res.data) };
  },

  create: async (payload: CreateProductPayload) => {
    const res = await apiRequest<Product>(ENDPOINTS.products, { method: 'POST', body: payload });
    return { ...res, data: normalizeProduct(res.data) };
  },

  update: async (productId: string, payload: UpdateProductPayload) => {
    const res = await apiRequest<Product>(ENDPOINTS.productDetail(productId), {
      method: 'PATCH',
      body: payload,
    });
    return { ...res, data: normalizeProduct(res.data) };
  },

  delete: (productId: string) =>
    apiRequest<void>(ENDPOINTS.productDetail(productId), { method: 'DELETE' }),

  uploadReferenceImage: async (
    productId: string,
    file: File,
    metadata?: { image_type?: 'normal' | 'reference'; angle_label?: string },
  ) => {
    const formData = new FormData();
    formData.append('images', file);
    if (metadata?.image_type) formData.append('image_type', metadata.image_type);
    if (metadata?.angle_label) formData.append('angle_label', metadata.angle_label);
    const res = await apiRequest<ProductReferenceImage | ProductReferenceImage[]>(
      ENDPOINTS.productReferenceImages(productId),
      {
        method: 'POST',
        body: formData,
        timeoutMs: 60_000,
      },
    );
    const first = Array.isArray(res.data) ? res.data[0] : res.data;
    return {
      ...res,
      data: first
        ? { ...first, image_url: resolveMediaUrl(first.image_url) ?? first.image_url }
        : (first as unknown as ProductReferenceImage),
    };
  },

  deleteReferenceImage: (productId: string, imageId: string) =>
    apiRequest<void>(ENDPOINTS.productReferenceImageDetail(productId, imageId), {
      method: 'DELETE',
    }),
};

export const batchesApi = {
  list: (params?: {
    page?: number;
    page_size?: number;
    product_id?: string;
    status?: string;
    search?: string;
  }) => apiRequest<Batch[]>(ENDPOINTS.batches, { method: 'GET', query: params }),

  getById: (batchId: string) =>
    apiRequest<Batch>(ENDPOINTS.batchDetail(batchId), { method: 'GET' }),

  create: (payload: CreateBatchPayload) =>
    apiRequest<Batch>(ENDPOINTS.batches, { method: 'POST', body: payload }),

  update: (batchId: string, payload: UpdateBatchPayload) =>
    apiRequest<Batch>(ENDPOINTS.batchDetail(batchId), { method: 'PATCH', body: payload }),
};

export const inspectionsApi = {
  submit: (
    payload: CreateInspectionPayload,
    options?: { onUploadProgress?: (percent: number) => void; signal?: AbortSignal },
  ) => {
    const formData = new FormData();
    formData.append('product_id', payload.product_id);
    formData.append('image', payload.image);
    if (payload.batch_id) formData.append('batch_id', payload.batch_id);
    if (payload.serial_number) formData.append('serial_number', payload.serial_number);
    if (payload.barcode_value) formData.append('barcode_value', payload.barcode_value);
    if (payload.production_line_id) formData.append('production_line_id', payload.production_line_id);
    if (payload.camera_id) formData.append('camera_id', payload.camera_id);
    if (payload.captured_at) formData.append('captured_at', payload.captured_at);
    if (payload.source) formData.append('source', payload.source);
    if (payload.operator_note) formData.append('operator_note', payload.operator_note);

    return apiRequest<InspectionAccepted>(ENDPOINTS.inspections, {
      method: 'POST',
      body: formData,
      timeoutMs: 60_000,
      onUploadProgress: options?.onUploadProgress,
      signal: options?.signal,
    });
  },

  list: async (filters?: InspectionListFilters) => {
    const res = await apiRequest<Inspection[]>(ENDPOINTS.inspections, {
      method: 'GET',
      query: filters as Record<string, string | number | boolean | undefined>,
    });
    return { ...res, data: (res.data ?? []).map(normalizeInspection) };
  },

  getById: async (inspectionId: string, signal?: AbortSignal) => {
    const res = await apiRequest<Inspection>(ENDPOINTS.inspectionDetail(inspectionId), {
      method: 'GET',
      signal,
    });
    return { ...res, data: normalizeInspection(res.data) };
  },

  submitReview: async (inspectionId: string, review: ReviewSubmission) => {
    const res = await apiRequest<Inspection>(ENDPOINTS.inspectionReview(inspectionId), {
      method: 'POST',
      body: review,
    });
    return { ...res, data: normalizeInspection(res.data) };
  },

  getRootCause: async (inspectionId: string): Promise<ApiEnvelope<RootCauseAnalysis>> => {
    const res = await apiRequest<Record<string, unknown>>(
      ENDPOINTS.inspectionRootCause(inspectionId),
      { method: 'GET' },
    );
    const raw = res.data ?? {};
    const factorsRaw = Array.isArray(raw.factors)
      ? raw.factors
      : Array.isArray(raw.possible_contributing_factors)
        ? raw.possible_contributing_factors
        : [];
    return {
      ...res,
      data: {
        inspection_id: String(raw.inspection_id ?? inspectionId),
        status: raw.status === 'available' ? 'ready' : String(raw.status ?? 'insufficient_data'),
        disclaimer:
          typeof raw.disclaimer === 'string'
            ? raw.disclaimer
            : typeof raw.explanation === 'string'
              ? raw.explanation
              : undefined,
        factors: factorsRaw as RootCauseAnalysis['factors'],
        missing_data: Array.isArray(raw.missing_data) ? (raw.missing_data as string[]) : [],
      },
    };
  },
};

export const analyticsApi = {
  getDefects: async (params?: {
    product_id?: string;
    date_from?: string;
    date_to?: string;
  }): Promise<ApiEnvelope<DefectAnalytics>> => {
    const res = await apiRequest<Record<string, unknown>>(ENDPOINTS.analyticsDefects, {
      method: 'GET',
      query: params,
    });
    const raw = res.data ?? {};

    const defectTrends = Array.isArray(raw.defect_trends)
      ? (raw.defect_trends as DefectAnalytics['defect_trends'])
      : Array.isArray(raw.defect_trend)
        ? (raw.defect_trend as Array<Record<string, unknown>>).map((item) => ({
            date: String(item.period ?? ''),
            total_defects: Number(item.defect_count ?? 0),
            pass_rate:
              typeof item.defect_rate === 'number'
                ? Number((100 - item.defect_rate).toFixed(1))
                : null,
          }))
        : [];

    const defectCategories = Array.isArray(raw.defect_categories)
      ? (raw.defect_categories as DefectAnalytics['defect_categories'])
      : Array.isArray(raw.common_categories)
        ? (raw.common_categories as DefectAnalytics['defect_categories'])
        : [];

    let severityDistribution: DefectAnalytics['severity_distribution'] = [];
    if (Array.isArray(raw.severity_distribution)) {
      severityDistribution = raw.severity_distribution as DefectAnalytics['severity_distribution'];
    } else if (raw.severity_distribution && typeof raw.severity_distribution === 'object') {
      const s = raw.severity_distribution as Record<string, unknown>;
      severityDistribution = (['low', 'medium', 'high', 'critical'] as Severity[]).map((sev) => ({
        severity: sev,
        count: Number(s[sev] ?? 0),
      }));
    }

    const batchComparisons = Array.isArray(raw.batch_comparisons)
      ? (raw.batch_comparisons as Array<Record<string, unknown>>).map((b) => ({
          batch_code: String(b.batch_code ?? 'Batch'),
          defect_rate:
            typeof b.defect_rate === 'number'
              ? b.defect_rate
              : Number(b.total_inspections ?? 0) > 0
                ? Number(
                    ((Number(b.defect_count ?? 0) / Number(b.total_inspections ?? 1)) * 100).toFixed(
                      1,
                    ),
                  )
                : 0,
          average_score:
            typeof b.average_quality_score === 'number'
              ? b.average_quality_score
              : typeof b.average_score === 'number'
                ? b.average_score
                : null,
        }))
      : undefined;

    return {
      ...res,
      data: {
        defect_trends: defectTrends,
        defect_categories: defectCategories,
        severity_distribution: severityDistribution,
        batch_comparisons: batchComparisons,
      },
    };
  },

  getPredictiveQuality: async (params?: {
    product_id?: string;
    line_id?: string;
  }): Promise<ApiEnvelope<PredictiveQuality>> => {
    const res = await apiRequest<Record<string, unknown>>(ENDPOINTS.analyticsPredictiveQuality, {
      method: 'GET',
      query: params,
    });
    const raw = res.data ?? {};
    let uncertainty: string | null = null;
    if (typeof raw.uncertainty === 'string') {
      uncertainty = raw.uncertainty;
    } else if (raw.uncertainty && typeof raw.uncertainty === 'object') {
      const u = raw.uncertainty as Record<string, unknown>;
      uncertainty = `${u.lower_bound ?? 0}% – ${u.upper_bound ?? 0}% (${String(u.method ?? 'interval')})`;
    }
    let trainingRange: string | null = null;
    if (typeof raw.training_data_range === 'string') {
      trainingRange = raw.training_data_range;
    } else if (raw.training_data_range && typeof raw.training_data_range === 'object') {
      const tr = raw.training_data_range as Record<string, unknown>;
      trainingRange = `${String(tr.start ?? '')} to ${String(tr.end ?? '')}`;
    }
    const warnings = Array.isArray(raw.warnings) ? (raw.warnings as string[]) : [];
    const limitations = Array.isArray(raw.limitations) ? (raw.limitations as string[]) : [];

    return {
      ...res,
      data: {
        status: raw.status === 'available' ? 'ready' : String(raw.status ?? 'insufficient_data'),
        forecast_window: typeof raw.forecast_window === 'string' ? raw.forecast_window : null,
        risk_level: typeof raw.risk_level === 'string' ? raw.risk_level : null,
        predicted_defect_rate:
          typeof raw.predicted_defect_rate === 'number' ? raw.predicted_defect_rate : null,
        uncertainty,
        training_data_range: trainingRange,
        sample_count: typeof raw.sample_count === 'number' ? raw.sample_count : null,
        model_version: typeof raw.model_version === 'string' ? raw.model_version : null,
        generated_at: typeof raw.generated_at === 'string' ? raw.generated_at : null,
        warnings,
        message:
          typeof raw.message === 'string'
            ? raw.message
            : warnings[0] ?? limitations[0] ?? null,
      },
    };
  },
};

export const reportsApi = {
  request: async (payload: ReportRequestPayload): Promise<ApiEnvelope<ReportRecord>> => {
    const reportType = payload.report_type ?? (payload.inspection_id ? 'inspection' : 'summary');
    const body = {
      report_type: reportType,
      inspection_id: reportType === 'inspection' ? payload.inspection_id ?? null : null,
      filters: {
        product_id: payload.product_id ?? null,
        batch_id: payload.batch_id ?? null,
        production_line_id: payload.production_line_id ?? null,
        decision: payload.decision ?? null,
        date_from: normalizeDateBoundary(payload.date_from, false),
        date_to: normalizeDateBoundary(payload.date_to, true),
      },
    };
    const res = await apiRequest<ReportRecord>(ENDPOINTS.reports, { method: 'POST', body });
    return {
      ...res,
      data: {
        ...res.data,
        download_url: resolveMediaUrl(res.data?.download_url),
      },
    };
  },

  getById: async (reportId: string): Promise<ApiEnvelope<ReportRecord>> => {
    const res = await apiRequest<ReportRecord>(ENDPOINTS.reportDetail(reportId), { method: 'GET' });
    return {
      ...res,
      data: {
        ...res.data,
        download_url: resolveMediaUrl(res.data?.download_url),
      },
    };
  },
};

export const settingsApi = {
  getQualityRules: async (): Promise<ApiEnvelope<QualityRules>> => {
    const res = await apiRequest<Record<string, unknown>>(ENDPOINTS.settingsQualityRules, {
      method: 'GET',
    });
    return {
      ...res,
      data: normalizeQualityRulesEnvelope(res.data ?? {}),
    };
  },

  updateQualityRules: async (payload: Partial<QualityRules>): Promise<ApiEnvelope<QualityRules>> => {
    const rulesPatch: Record<string, unknown> = {};
    if (payload.pass_min_score !== undefined) rulesPatch.pass_min_score = payload.pass_min_score;
    if (payload.manual_review_min_score !== undefined)
      rulesPatch.manual_review_min_score = payload.manual_review_min_score;
    if (payload.critical_defect_forces_fail !== undefined)
      rulesPatch.fail_on_critical_defect = payload.critical_defect_forces_fail;
    if (payload.unresolved_anomaly_forces_review !== undefined)
      rulesPatch.manual_review_on_unknown_anomaly = payload.unresolved_anomaly_forces_review;
    if (payload.severity_penalties !== undefined)
      rulesPatch.severity_penalties = payload.severity_penalties;
    if (payload.critical_defect_types !== undefined)
      rulesPatch.critical_defect_types = payload.critical_defect_types;

    const res = await apiRequest<Record<string, unknown>>(ENDPOINTS.settingsQualityRules, {
      method: 'PATCH',
      body: { rules: rulesPatch },
    });
    return {
      ...res,
      data: normalizeQualityRulesEnvelope(res.data ?? {}),
    };
  },
};

export const modelsApi = {
  list: () =>
    apiRequest<ModelsOverviewRecord>(ENDPOINTS.models, { method: 'GET' }),

  getReadiness: () =>
    apiRequest<FamilyReadinessRecord[]>(ENDPOINTS.modelsReadiness, { method: 'GET' }),
};

export const videosApi = {
  upload: async (
    params: {
      video: File;
      product_family?: string;
      product_profile?: string;
      camera_view?: string;
      product_id?: string;
      batch_id?: string;
      sample_fps?: number;
      auto_start?: boolean;
    },
    options?: { onUploadProgress?: (percent: number) => void; signal?: AbortSignal },
  ): Promise<ApiEnvelope<VideoUploadResult>> => {
    const formData = new FormData();
    formData.append('video', params.video);
    formData.append('product_family', params.product_family ?? 'electronic_pcbs');
    if (params.product_profile) formData.append('product_profile', params.product_profile);
    if (params.camera_view) formData.append('camera_view', params.camera_view);
    if (params.product_id) formData.append('product_id', params.product_id);
    if (params.batch_id) formData.append('batch_id', params.batch_id);
    if (typeof params.sample_fps === 'number') {
      formData.append('sample_fps', String(params.sample_fps));
    }
    formData.append('auto_start', String(Boolean(params.auto_start)));

    return apiRequest<VideoUploadResult>(ENDPOINTS.videos, {
      method: 'POST',
      body: formData,
      timeoutMs: 120_000,
      onUploadProgress: options?.onUploadProgress,
      signal: options?.signal,
    });
  },

  start: (videoId: string) =>
    apiRequest<VideoStartResult>(ENDPOINTS.videoStart(videoId), { method: 'POST' }),

  list: async (params?: { page?: number; page_size?: number }) => {
    const res = await apiRequest<VideoInspectionSummary[]>(ENDPOINTS.videos, {
      method: 'GET',
      query: params,
    });
    return {
      ...res,
      data: (res.data ?? []).map((item) => ({
        ...item,
        report_download_url: resolveMediaUrl(item.report_download_url),
      })),
    };
  },

  getById: async (videoId: string, signal?: AbortSignal) => {
    const res = await apiRequest<VideoInspectionDetail>(ENDPOINTS.videoDetail(videoId), {
      method: 'GET',
      signal,
    });
    return {
      ...res,
      data: {
        ...res.data,
        report_download_url: resolveMediaUrl(res.data.report_download_url),
        products: (res.data.products ?? []).map(normalizeTrackedProduct),
      },
    };
  },

  listProducts: async (videoId: string) => {
    const res = await apiRequest<TrackedProductRecord[]>(ENDPOINTS.videoProducts(videoId), {
      method: 'GET',
    });
    return { ...res, data: (res.data ?? []).map(normalizeTrackedProduct) };
  },

  getProductDetail: async (videoId: string, trackingLabel: string) => {
    const res = await apiRequest<TrackedProductRecord>(
      ENDPOINTS.videoProductDetail(videoId, trackingLabel),
      { method: 'GET' },
    );
    return { ...res, data: normalizeTrackedProduct(res.data) };
  },

  getReport: async (videoId: string) => {
    const res = await apiRequest<VideoReportRecord>(ENDPOINTS.videoReport(videoId), {
      method: 'GET',
    });
    return {
      ...res,
      data: {
        ...res.data,
        download_url: resolveMediaUrl(res.data.download_url),
      },
    };
  },
};
