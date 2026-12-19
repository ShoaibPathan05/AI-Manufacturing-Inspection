import type { AngleCoverageEntry } from '@/lib/inspection/referenceAngles';

export type { AngleCoverageEntry };

export type Decision = 'PASS' | 'FAIL' | 'MANUAL_REVIEW';

export type InspectionStatus = 'queued' | 'processing' | 'completed' | 'failed';

export type Severity = 'low' | 'medium' | 'high' | 'critical';

export type DefectSource = 'known_model' | 'anomaly_model' | 'human_review';

export type ReviewState = 'pending' | 'confirmed' | 'rejected' | 'corrected';

export type ReviewAction =
  | 'confirm_defect'
  | 'false_positive'
  | 'correct_defect_type'
  | 'change_severity'
  | 'accept_with_reason';

export type ReferenceProfileStatus = 'not_ready' | 'building' | 'ready' | 'failed';

export type InspectionSource = 'upload' | 'webcam' | 'ip_camera' | 'video_upload';

export interface VideoInspectionSession {
  session_id: string;
  video_name: string;
  file_size_bytes: number;
  duration_sec: number;
  width: number;
  height: number;
  sampling_fps: number;
  total_detected: number;
  pass_count: number;
  fail_count: number;
  review_count: number;
  status: 'processing' | 'paused' | 'completed' | 'cancelled' | 'failed';
  created_at: string;
  completed_at: string | null;
  is_demo?: boolean;
  error_message?: string | null;
}

export interface CategoryCheckItem {
  zone: 'CAP' | 'LABEL' | 'EDGE' | 'SURFACE' | 'LABEL CODE';
  label: string;
  status: 'OK' | 'NG' | 'REVIEW' | 'VALID' | 'INVALID' | 'NOT_VERIFIED';
  detail: string;
}

export type SessionMode = 'workspace' | 'demo';

export type MetadataProvenance = 'extracted' | 'inferred' | 'manual' | 'unavailable';

export interface ExtractedMetadataField {
  value: string | null;
  provenance: MetadataProvenance;
  detail?: string;
}

export interface ImageExtractedMetadata {
  product_code: ExtractedMetadataField;
  serial_number: ExtractedMetadataField;
  batch_code: ExtractedMetadataField;
  barcodes: string[];
  ocr_snippets: string[];
  product_marking?: string | null;
}

export interface ImageInspectionItem {
  image_id: string;
  file_name: string;
  image_url: string;
  width: number;
  height: number;
  file_size_bytes: number;
  status: 'completed' | 'failed';
  error_message?: string | null;
  decision: Decision | null;
  quality_score: number | null;
  defects: Defect[];
  extracted_metadata?: ImageExtractedMetadata;
  view_label?: string;
}

export type UserRole = 'admin' | 'supervisor' | 'operator' | 'inspector';

export interface AuthUser {
  user_id: string;
  name: string;
  email: string;
  role: UserRole;
  factory_name: string;
  station_label: string;
}

/** Normalized 0..1 bounding box relative to rendered image bounds. */
export interface BBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Defect {
  defect_id: string;
  defect_type: string;
  source: DefectSource;
  severity: Severity;
  confidence: number | null;
  anomaly_score: number | null;
  bbox: BBox | null;
  affected_area_px: number | null;
  affected_area_ratio: number | null;
  affected_area_mm2: number | null;
  penalty_points?: number | null;
  explanation?: string | null;
  evidence_image_url?: string | null;
  heatmap_url?: string | null;
}

export interface ModelSummary {
  model_name: string;
  model_version: string;
  inference_status: string;
  warnings: string[];
}

export interface ScoreBreakdownItem {
  defect_id?: string | null;
  label: string;
  penalty: number;
  rule_reason?: string | null;
}

export interface Inspection {
  inspection_id: string;
  product_id: string;
  product_code?: string | null;
  product_name?: string | null;
  batch_id: string | null;
  batch_code?: string | null;
  serial_number: string | null;
  barcode_value?: string | null;
  production_line_id?: string | null;
  camera_id?: string | null;
  source?: InspectionSource;
  status: InspectionStatus;
  decision: Decision | null;
  quality_score: number | null;
  quality_rule_version?: string | null;
  score_breakdown?: ScoreBreakdownItem[] | null;
  defects: Defect[];
  defect_count?: number;
  model_summary?: ModelSummary | null;
  image_url?: string | null;
  image_storage_uri?: string | null;
  heatmap_url?: string | null;
  operator_note?: string | null;
  video_session_id?: string | null;
  track_id?: string | null;
  category_checks?: CategoryCheckItem[];
  created_at: string;
  completed_at: string | null;
  review_state?: ReviewState | string | null;
  reviewer_notes?: string | null;
  reviewed_by?: string | null;
  image_count?: number;
  grouping_mode?: 'single_product' | 'separate_products';
  images?: ImageInspectionItem[];
  extracted_metadata?: ImageExtractedMetadata;
  deduplicated_defect_count?: number;
  raw_defect_detections?: number;
  matched_product_id?: string | null;
  matched_reference_view?: string | null;
  angle_coverage?: AngleCoverageEntry[];
  is_demo?: boolean;
}

export interface InspectionAccepted {
  inspection_id: string;
  status: Extract<InspectionStatus, 'queued' | 'processing'>;
  status_url: string;
}

export interface CreateInspectionPayload {
  product_id: string;
  image: File;
  batch_id?: string;
  serial_number?: string;
  barcode_value?: string;
  production_line_id?: string;
  camera_id?: string;
  captured_at?: string;
  source?: InspectionSource;
  operator_note?: string;
}

export interface InspectionListFilters {
  page?: number;
  page_size?: number;
  product_id?: string;
  batch_id?: string;
  production_line_id?: string;
  decision?: Decision;
  status?: InspectionStatus;
  review_state?: ReviewState;
  defect_type?: string;
  search?: string;
  date_from?: string;
  date_to?: string;
}

export interface ReviewSubmission {
  action: ReviewAction;
  defect_id?: string;
  corrected_defect_type?: string;
  corrected_severity?: Severity;
  reason: string;
}

export interface Product {
  product_id: string;
  product_code: string;
  name: string;
  category: string;
  material_type?: string | null;
  description: string | null;
  inspection_criteria: Record<string, unknown> | null;
  reference_profile_status: ReferenceProfileStatus;
  active: boolean;
  archived_at?: string | null;
  reference_images?: ProductReferenceImage[];
  reference_image_count?: number | null;
  inspection_count?: number | null;
  created_at: string;
  updated_at: string;
}

export interface ProductReferenceImage {
  reference_image_id: string;
  product_id: string;
  image_url: string;
  storage_uri?: string | null;
  image_type: 'normal' | 'reference' | 'closeup';
  angle_label?: string | null;
  file_name?: string | null;
  file_size_bytes?: number | null;
  status?: 'active' | 'pending' | 'local';
  created_at: string;
}

export interface CreateProductPayload {
  product_code: string;
  name: string;
  category: string;
  description?: string;
  inspection_criteria?: Record<string, unknown>;
  active?: boolean;
}

export type UpdateProductPayload = Partial<CreateProductPayload>;

export interface Batch {
  batch_id: string;
  product_id: string;
  product_code?: string | null;
  product_name?: string | null;
  batch_code: string;
  production_line_id: string | null;
  planned_quantity: number | null;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface CreateBatchPayload {
  product_id: string;
  batch_code: string;
  production_line_id?: string;
  planned_quantity?: number;
  status?: string;
  started_at?: string;
}

export type UpdateBatchPayload = Partial<CreateBatchPayload>;

export interface HealthStatus {
  status: string;
  version?: string;
  database?: string;
  ai_model_loaded?: boolean;
}

export interface LineCameraSummary {
  line_id: string;
  line_name: string;
  camera_id?: string | null;
  camera_name?: string | null;
  status: 'active' | 'paused' | 'offline' | string;
  throughput_per_min?: number | null;
}

export interface DashboardOverview {
  total_inspections: number;
  pass_count?: number;
  fail_count?: number;
  manual_review_count: number;
  pass_rate: number | null;
  fail_rate: number | null;
  defect_rate: number | null;
  average_quality_score: number | null;
  recent_inspections: Inspection[];
  defect_distribution: Array<{ defect_type: string; count: number }>;
  batch_trend?: Array<{ date: string; pass_count: number; fail_count: number; manual_review_count: number }>;
  line_summaries?: LineCameraSummary[];
}

export interface DefectAnalytics {
  defect_trends: Array<{ date: string; total_defects: number; pass_rate?: number | null }>;
  defect_categories: Array<{ defect_type: string; count: number; percentage?: number | null }>;
  severity_distribution: Array<{ severity: Severity; count: number }>;
  batch_comparisons?: Array<{ batch_code: string; defect_rate: number; average_score: number | null }>;
}

export interface PredictiveQuality {
  status: 'ready' | 'insufficient_data' | string;
  forecast_window: string | null;
  risk_level: 'low' | 'medium' | 'high' | string | null;
  predicted_defect_rate: number | null;
  uncertainty: string | null;
  training_data_range: string | null;
  sample_count: number | null;
  model_version: string | null;
  generated_at: string | null;
  warnings?: string[];
  message?: string | null;
}

export interface RootCauseFactor {
  factor_type: string;
  factor_name: string;
  observed_value: string;
  baseline_value: string;
  time_window: string;
  supporting_inspection_count: number;
  data_coverage: string;
  confidence_or_strength: number | null;
  explanation: string;
  recommended_check: string;
}

export interface RootCauseAnalysis {
  inspection_id: string;
  status: 'ready' | 'insufficient_data' | string;
  disclaimer?: string;
  factors: RootCauseFactor[];
  missing_data?: string[];
}

export interface ReportRequestPayload {
  report_type?: 'inspection' | 'summary';
  date_from?: string;
  date_to?: string;
  product_id?: string;
  batch_id?: string;
  production_line_id?: string;
  inspection_id?: string;
  decision?: Decision;
}

export interface ReportRecord {
  report_id: string;
  report_type?: 'inspection' | 'summary' | string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  download_url: string | null;
  error_message?: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface QualityRules {
  version: string;
  pass_min_score: number;
  manual_review_min_score: number;
  fail_max_score?: number;
  critical_defect_forces_fail: boolean;
  unresolved_anomaly_forces_review: boolean;
  severity_penalties: Record<Severity, number>;
  allowed_defect_types?: string[];
  max_acceptable_severity?: Severity;
  max_permitted_defect_count?: number;
  critical_defect_types?: string[];
  detection_confidence_threshold?: number;
  min_defect_size_px?: number;
  detection_sensitivity?: 'conservative' | 'balanced' | 'high';
  default_material_type?: string;
  default_batch_code?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface FamilyReadinessRecord {
  family_id: string;
  display_name: string;
  coverage_status: string;
  yolo_readiness: string;
  patchcore_readiness: string;
  local_image_count: number;
  limitations: string[];
}

export interface RegisteredManifestSummary {
  model_id: string;
  model_version: string;
  model_type: string;
  artifact_format: string;
  product_families: string[];
  product_profiles: string[];
  status: string;
  dataset_version: string;
  calibrated_thresholds: Record<string, number>;
  validation_metrics: Record<string, unknown>;
}

export interface ModelsOverviewRecord {
  device: string;
  base_artifacts: Array<{
    model_name: string;
    capability: string;
    defect_fine_tuned: boolean;
    checkpoint_available: boolean;
    onnx_available: boolean;
    onnxruntime_installed: boolean;
    notes: string;
  }>;
  registered_manifests: RegisteredManifestSummary[];
}

export type BackendVideoStatus =
  | 'UPLOADED'
  | 'QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'PARTIALLY_COMPLETED'
  | 'FAILED';

export interface VideoUploadResult {
  video_id: string;
  status: BackendVideoStatus;
  original_filename: string;
  content_type: string;
  file_size_bytes: number;
  width: number | null;
  height: number | null;
  fps: number | null;
  total_frames: number | null;
  duration_seconds: number | null;
  product_family: string;
  status_url: string;
  start_url: string;
  created_at: string;
}

export interface VideoStartResult {
  video_id: string;
  status: BackendVideoStatus;
  progress_percent: number;
  status_url: string;
}

export interface TrackedProductRecord {
  id: string;
  tracking_label: string;
  inspection_id: string | null;
  first_timestamp_sec: number;
  last_timestamp_sec: number;
  best_frame_index: number;
  best_timestamp_sec: number;
  best_frame_sharpness: number | null;
  bbox: { x: number; y: number; width: number; height: number } | null;
  product_family: string;
  detection_confidence: number | null;
  tracking_status: string;
  quality_score: number | null;
  anomaly_score: number | null;
  decision: Decision;
  severity: Severity | null;
  explanation: string;
  scoring_breakdown: Record<string, unknown>;
  model_info: Record<string, unknown>;
  crop_image_url: string | null;
  annotated_image_url: string | null;
  heatmap_image_url: string | null;
  created_at: string;
}

export interface VideoInspectionSummary {
  video_id: string;
  status: BackendVideoStatus;
  progress_percent: number;
  original_filename: string;
  product_family: string;
  product_id: string | null;
  batch_id: string | null;
  duration_seconds: number | null;
  fps: number | null;
  width: number | null;
  height: number | null;
  total_frames: number | null;
  sampled_frames: number;
  frames_inspected: number;
  total_products_detected: number;
  passed_count: number;
  failed_count: number;
  manual_review_count: number;
  tracking_failures_count: number;
  report_id: string | null;
  report_download_url: string | null;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface VideoInspectionDetail extends VideoInspectionSummary {
  summary: Record<string, unknown>;
  products: TrackedProductRecord[];
}

export interface VideoReportRecord {
  video_id: string;
  report_id: string | null;
  status: string;
  download_url: string | null;
  summary: Record<string, unknown>;
}
