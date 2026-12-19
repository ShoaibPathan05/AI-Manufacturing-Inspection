import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  analyticsApi,
  batchesApi,
  dashboardApi,
  inspectionsApi,
  modelsApi,
  productsApi,
  reportsApi,
  settingsApi,
  videosApi,
} from '@/lib/api';
import type {
  CreateBatchPayload,
  CreateInspectionPayload,
  CreateProductPayload,
  InspectionListFilters,
  QualityRules,
  ReportRequestPayload,
  ReviewSubmission,
  UpdateBatchPayload,
  UpdateProductPayload,
} from '@/types';

export const QUERY_KEYS = {
  dashboardOverview: ['dashboard', 'overview'] as const,
  products: (params?: { page?: number; page_size?: number; search?: string; active?: boolean }) =>
    ['products', params] as const,
  productDetail: (productId: string) => ['products', productId] as const,
  batches: (params?: {
    page?: number;
    page_size?: number;
    product_id?: string;
    status?: string;
    search?: string;
  }) => ['batches', params] as const,
  batchDetail: (batchId: string) => ['batches', batchId] as const,
  inspections: (filters?: InspectionListFilters) => ['inspections', filters] as const,
  inspectionDetail: (inspectionId: string) => ['inspections', inspectionId] as const,
  analyticsDefects: (params?: { product_id?: string; date_from?: string; date_to?: string }) =>
    ['analytics', 'defects', params] as const,
  predictiveQuality: (params?: { product_id?: string; line_id?: string }) =>
    ['analytics', 'predictive-quality', params] as const,
  rootCause: (inspectionId: string) => ['inspections', inspectionId, 'root-cause'] as const,
  qualityRules: ['settings', 'quality-rules'] as const,
  reportDetail: (reportId: string) => ['reports', reportId] as const,
  modelsOverview: ['models', 'overview'] as const,
  modelReadiness: ['models', 'readiness'] as const,
  videos: (params?: { page?: number; page_size?: number }) => ['videos', params] as const,
  videoDetail: (videoId: string) => ['videos', videoId] as const,
};

export function useDashboardOverview() {
  return useQuery({
    queryKey: QUERY_KEYS.dashboardOverview,
    queryFn: ({ signal }) => dashboardApi.getOverview(signal),
    retry: 0,
  });
}

export function useProducts(params?: {
  page?: number;
  page_size?: number;
  search?: string;
  active?: boolean;
}) {
  return useQuery({
    queryKey: QUERY_KEYS.products(params),
    queryFn: () => productsApi.list(params),
    retry: 0,
  });
}

export function useProductDetail(productId?: string) {
  return useQuery({
    queryKey: QUERY_KEYS.productDetail(productId ?? ''),
    queryFn: () => productsApi.getById(productId!),
    enabled: Boolean(productId),
    retry: 0,
  });
}

export function useBatches(params?: {
  page?: number;
  page_size?: number;
  product_id?: string;
  status?: string;
  search?: string;
}) {
  return useQuery({
    queryKey: QUERY_KEYS.batches(params),
    queryFn: () => batchesApi.list(params),
    retry: 0,
  });
}

export function useBatchDetail(batchId?: string) {
  return useQuery({
    queryKey: QUERY_KEYS.batchDetail(batchId ?? ''),
    queryFn: () => batchesApi.getById(batchId!),
    enabled: Boolean(batchId),
    retry: 0,
  });
}

export function useInspections(filters?: InspectionListFilters) {
  return useQuery({
    queryKey: QUERY_KEYS.inspections(filters),
    queryFn: () => inspectionsApi.list(filters),
    retry: 0,
  });
}

export function useInspectionDetail(inspectionId?: string) {
  return useQuery({
    queryKey: QUERY_KEYS.inspectionDetail(inspectionId ?? ''),
    queryFn: ({ signal }) => inspectionsApi.getById(inspectionId!, signal),
    enabled: Boolean(inspectionId),
    refetchInterval: (query) => {
      const status = query.state.data?.data?.status;
      return status === 'queued' || status === 'processing' ? 400 : false;
    },
    retry: 0,
  });
}

export function useDefectAnalytics(params?: {
  product_id?: string;
  date_from?: string;
  date_to?: string;
}) {
  return useQuery({
    queryKey: QUERY_KEYS.analyticsDefects(params),
    queryFn: () => analyticsApi.getDefects(params),
    retry: 0,
  });
}

export function usePredictiveQuality(params?: { product_id?: string; line_id?: string }) {
  return useQuery({
    queryKey: QUERY_KEYS.predictiveQuality(params),
    queryFn: () => analyticsApi.getPredictiveQuality(params),
    retry: 0,
  });
}

export function useRootCauseAnalysis(inspectionId?: string) {
  return useQuery({
    queryKey: QUERY_KEYS.rootCause(inspectionId ?? ''),
    queryFn: () => inspectionsApi.getRootCause(inspectionId!),
    enabled: Boolean(inspectionId),
    retry: 0,
  });
}

export function useQualityRules() {
  return useQuery({
    queryKey: QUERY_KEYS.qualityRules,
    queryFn: () => settingsApi.getQualityRules(),
    retry: 0,
  });
}

export function useCreateProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateProductPayload) => productsApi.create(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
    },
  });
}

export function useUpdateProduct(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateProductPayload) => productsApi.update(productId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: QUERY_KEYS.productDetail(productId) });
    },
  });
}

export function useDeleteProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (productId: string) => productsApi.delete(productId),
    onSuccess: (_data, productId) => {
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: QUERY_KEYS.productDetail(productId) });
    },
  });
}

export function useUploadReferenceImage(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      file,
      image_type,
      angle_label,
    }: {
      file: File;
      image_type?: 'normal' | 'reference';
      angle_label?: string;
    }) => productsApi.uploadReferenceImage(productId, file, { image_type, angle_label }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QUERY_KEYS.productDetail(productId) });
      qc.invalidateQueries({ queryKey: ['products'] });
    },
  });
}

export function useDeleteReferenceImage(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (imageId: string) => productsApi.deleteReferenceImage(productId, imageId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QUERY_KEYS.productDetail(productId) });
      qc.invalidateQueries({ queryKey: ['products'] });
    },
  });
}

export function useCreateBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateBatchPayload) => batchesApi.create(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['batches'] });
    },
  });
}

export function useUpdateBatch(batchId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateBatchPayload) => batchesApi.update(batchId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['batches'] });
      qc.invalidateQueries({ queryKey: QUERY_KEYS.batchDetail(batchId) });
    },
  });
}

export function useSubmitInspection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      payload,
      onUploadProgress,
      signal,
    }: {
      payload: CreateInspectionPayload;
      onUploadProgress?: (percent: number) => void;
      signal?: AbortSignal;
    }) => inspectionsApi.submit(payload, { onUploadProgress, signal }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inspections'] });
      qc.invalidateQueries({ queryKey: QUERY_KEYS.dashboardOverview });
    },
  });
}

export function useSubmitReview(inspectionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (review: ReviewSubmission) => inspectionsApi.submitReview(inspectionId, review),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QUERY_KEYS.inspectionDetail(inspectionId) });
      qc.invalidateQueries({ queryKey: ['inspections'] });
    },
  });
}

export function useUpdateQualityRules() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<QualityRules>) => settingsApi.updateQualityRules(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QUERY_KEYS.qualityRules });
    },
  });
}

export function useRequestReport() {
  return useMutation({
    mutationFn: (payload: ReportRequestPayload) => reportsApi.request(payload),
  });
}

export function useModelsOverview() {
  return useQuery({
    queryKey: QUERY_KEYS.modelsOverview,
    queryFn: () => modelsApi.list(),
    retry: 0,
    staleTime: 60_000,
  });
}

export function useModelReadiness() {
  return useQuery({
    queryKey: QUERY_KEYS.modelReadiness,
    queryFn: () => modelsApi.getReadiness(),
    retry: 0,
    staleTime: 60_000,
  });
}

export function useVideos(params?: { page?: number; page_size?: number }) {
  return useQuery({
    queryKey: QUERY_KEYS.videos(params),
    queryFn: () => videosApi.list(params),
    retry: 0,
    refetchInterval: 10_000,
  });
}

export function useVideoDetail(videoId: string | null | undefined) {
  return useQuery({
    queryKey: QUERY_KEYS.videoDetail(videoId ?? ''),
    queryFn: ({ signal }) => videosApi.getById(videoId!, signal),
    enabled: Boolean(videoId),
    retry: 0,
  });
}
