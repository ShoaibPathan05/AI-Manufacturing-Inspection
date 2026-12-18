import type {
  ApiEnvelope,
  Batch,
  CreateBatchPayload,
  CreateInspectionPayload,
  CreateProductPayload,
  DashboardOverview,
  DefectAnalytics,
  HealthStatus,
  Inspection,
  InspectionAccepted,
  InspectionListFilters,
  PredictiveQuality,
  Product,
  ProductReferenceImage,
  QualityRules,
  ReportRecord,
  ReportRequestPayload,
  ReviewSubmission,
  RootCauseAnalysis,
  UpdateBatchPayload,
  UpdateProductPayload,
} from '@/types';
import { apiRequest } from './client';
import { ENDPOINTS } from './endpoints';

export const healthApi = {
  get: (signal?: AbortSignal): Promise<ApiEnvelope<HealthStatus>> =>
    apiRequest<HealthStatus>(ENDPOINTS.health, { method: 'GET', signal, timeoutMs: 5_000 }),
};

export const dashboardApi = {
  getOverview: (signal?: AbortSignal): Promise<ApiEnvelope<DashboardOverview>> =>
    apiRequest<DashboardOverview>(ENDPOINTS.dashboardOverview, { method: 'GET', signal }),
};

export const productsApi = {
  list: (params?: { page?: number; page_size?: number; search?: string; active?: boolean }) =>
    apiRequest<Product[]>(ENDPOINTS.products, { method: 'GET', query: params }),

  getById: (productId: string) =>
    apiRequest<Product>(ENDPOINTS.productDetail(productId), { method: 'GET' }),

  create: (payload: CreateProductPayload) =>
    apiRequest<Product>(ENDPOINTS.products, { method: 'POST', body: payload }),

  update: (productId: string, payload: UpdateProductPayload) =>
    apiRequest<Product>(ENDPOINTS.productDetail(productId), { method: 'PATCH', body: payload }),

  delete: (productId: string) =>
    apiRequest<void>(ENDPOINTS.productDetail(productId), { method: 'DELETE' }),

  uploadReferenceImage: (
    productId: string,
    file: File,
    metadata?: { image_type?: 'normal' | 'reference'; angle_label?: string },
  ) => {
    const formData = new FormData();
    formData.append('image', file);
    if (metadata?.image_type) formData.append('image_type', metadata.image_type);
    if (metadata?.angle_label) formData.append('angle_label', metadata.angle_label);
    return apiRequest<ProductReferenceImage>(ENDPOINTS.productReferenceImages(productId), {
      method: 'POST',
      body: formData,
      timeoutMs: 60_000,
    });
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

  list: (filters?: InspectionListFilters) =>
    apiRequest<Inspection[]>(ENDPOINTS.inspections, {
      method: 'GET',
      query: filters as Record<string, string | number | boolean | undefined>,
    }),

  getById: (inspectionId: string, signal?: AbortSignal) =>
    apiRequest<Inspection>(ENDPOINTS.inspectionDetail(inspectionId), { method: 'GET', signal }),

  submitReview: (inspectionId: string, review: ReviewSubmission) =>
    apiRequest<Inspection>(ENDPOINTS.inspectionReview(inspectionId), {
      method: 'POST',
      body: review,
    }),

  getRootCause: (inspectionId: string) =>
    apiRequest<RootCauseAnalysis>(ENDPOINTS.inspectionRootCause(inspectionId), { method: 'GET' }),
};

export const analyticsApi = {
  getDefects: (params?: { product_id?: string; date_from?: string; date_to?: string }) =>
    apiRequest<DefectAnalytics>(ENDPOINTS.analyticsDefects, { method: 'GET', query: params }),

  getPredictiveQuality: (params?: { product_id?: string; line_id?: string }) =>
    apiRequest<PredictiveQuality>(ENDPOINTS.analyticsPredictiveQuality, {
      method: 'GET',
      query: params,
    }),
};

export const reportsApi = {
  request: (payload: ReportRequestPayload) =>
    apiRequest<ReportRecord>(ENDPOINTS.reports, { method: 'POST', body: payload }),

  getById: (reportId: string) =>
    apiRequest<ReportRecord>(ENDPOINTS.reportDetail(reportId), { method: 'GET' }),
};

export const settingsApi = {
  getQualityRules: () => apiRequest<QualityRules>(ENDPOINTS.settingsQualityRules, { method: 'GET' }),

  updateQualityRules: (payload: Partial<QualityRules>) =>
    apiRequest<QualityRules>(ENDPOINTS.settingsQualityRules, { method: 'PATCH', body: payload }),
};
