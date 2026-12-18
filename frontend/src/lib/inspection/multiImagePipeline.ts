import { inspectionsApi } from '@/lib/api';
import type { AngleCoverageEntry } from '@/lib/inspection/referenceAngles';
import {
  appendWorkspaceInspection,
  DEFAULT_QUALITY_RULES,
  loadWorkspaceData,
} from '@/lib/workspace/workspaceStore';
import type {
  Decision,
  Defect,
  ImageExtractedMetadata,
  ImageInspectionItem,
  Inspection,
  Product,
  QualityRules,
  Severity,
} from '@/types';

export type GroupingMode = 'single_product' | 'separate_products';

export interface BatchInspectionProgress {
  completed: number;
  total: number;
  currentFileName: string;
  percent: number;
}

export interface MultiImagePipelineResult {
  inspections: Inspection[];
  totalImages: number;
  failedImages: number;
  backendUsed: boolean;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string; format?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

const DEFAULT_BATCH_CHUNK_SIZE = 2;

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error(`Unable to read image file ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

async function loadImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) {
        reject(new Error('Image has zero dimensions.'));
        return;
      }
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => reject(new Error('Image decoding failed or file is corrupted.'));
    img.src = dataUrl;
  });
}

async function detectBarcodesInImage(dataUrl: string): Promise<string[]> {
  if (typeof window === 'undefined' || typeof window.BarcodeDetector !== 'function') {
    return [];
  }
  try {
    const detector = new window.BarcodeDetector({
      formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'data_matrix'],
    });
    const img = new Image();
    img.src = dataUrl;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to load image for barcode scan'));
    });

    // Scale down large frames for bounded memory usage during barcode scan
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const detected = await detector.detect(canvas);
    const values = detected
      .map((item) => item.rawValue?.trim())
      .filter((val): val is string => Boolean(val));
    return Array.from(new Set(values));
  } catch {
    return [];
  }
}

/**
 * Extracts visible barcode/QR metadata where supported by the browser.
 * Never fabricates product IDs or batch numbers when undetected.
 */
async function extractMetadataFromImage(
  _file: File,
  dataUrl: string,
): Promise<ImageExtractedMetadata> {
  const barcodes = await detectBarcodesInImage(dataUrl);

  let productCode: ImageExtractedMetadata['product_code'] = {
    value: null,
    provenance: 'unavailable',
    detail: 'No product code label or barcode detected in image',
  };
  let serialNumber: ImageExtractedMetadata['serial_number'] = {
    value: null,
    provenance: 'unavailable',
    detail: 'No visible serial number detected',
  };
  let batchCode: ImageExtractedMetadata['batch_code'] = {
    value: null,
    provenance: 'unavailable',
    detail: 'No visible batch identifier detected',
  };

  if (barcodes.length > 0) {
    const primaryCode = barcodes[0];
    // Check if QR/barcode contains structured key-value tokens like SKU=...;BATCH=...;SN=...
    const skuMatch = primaryCode.match(/(?:SKU|PROD|PRD|PID)[:=_-]?([A-Z0-9-]+)/i);
    const batchMatch = primaryCode.match(/(?:BATCH|LOT|BTH)[:=_-]?([A-Z0-9-]+)/i);
    const snMatch = primaryCode.match(/(?:SN|SER|SERIAL)[:=_-]?([A-Z0-9-]+)/i);

    productCode = {
      value: skuMatch ? skuMatch[1] : primaryCode,
      provenance: 'extracted',
      detail: 'Decoded via optical barcode/QR scan',
    };
    if (batchMatch) {
      batchCode = {
        value: batchMatch[1],
        provenance: 'extracted',
        detail: 'Decoded from barcode/QR payload',
      };
    }
    if (snMatch) {
      serialNumber = {
        value: snMatch[1],
        provenance: 'extracted',
        detail: 'Decoded from barcode/QR payload',
      };
    }
  }

  return {
    product_code: productCode,
    serial_number: serialNumber,
    batch_code: batchCode,
    barcodes,
    ocr_snippets: [],
    product_marking: barcodes.length > 0 ? `Barcode ${barcodes[0]}` : null,
  };
}

function buildSimulatedDemoDefects(fileName: string, index: number): Defect[] {
  const lower = fileName.toLowerCase();
  if (lower.includes('pass') || lower.includes('clean') || lower.includes('good') || index % 3 === 2) {
    return [];
  }

  if (lower.includes('crack') || index % 3 === 0) {
    return [
      {
        defect_id: createId('def'),
        defect_type: 'scratch',
        source: 'known_model',
        severity: 'high',
        confidence: 0.92,
        anomaly_score: null,
        bbox: { x: 0.56, y: 0.22, width: 0.16, height: 0.12 },
        affected_area_px: 1420,
        affected_area_ratio: 0.018,
        affected_area_mm2: null,
        penalty_points: 22,
      },
      {
        defect_id: createId('def'),
        defect_type: 'dent',
        source: 'known_model',
        severity: 'medium',
        confidence: 0.85,
        anomaly_score: null,
        bbox: { x: 0.24, y: 0.68, width: 0.12, height: 0.11 },
        affected_area_px: 880,
        affected_area_ratio: 0.011,
        affected_area_mm2: null,
        penalty_points: 12,
      },
    ];
  }

  return [
    {
      defect_id: createId('def'),
      defect_type: 'surface abnormality',
      source: 'anomaly_model',
      severity: 'medium',
      confidence: null,
      anomaly_score: 0.78,
      bbox: { x: 0.38, y: 0.41, width: 0.15, height: 0.14 },
      affected_area_px: 960,
      affected_area_ratio: 0.013,
      affected_area_mm2: null,
      penalty_points: 12,
    },
  ];
}

const SEVERITY_RANK: Record<Severity, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

/**
 * Filters raw detections using active AI Detection Settings and computes the
 * quality score + PASS / FAIL / MANUAL_REVIEW decision from configured Quality Rules.
 */
export function applyQualityRulesFilterAndScore(
  rawDefects: Defect[],
  rules: QualityRules = DEFAULT_QUALITY_RULES,
): { filteredDefects: Defect[]; score: number; decision: Decision } {
  const minConf = (rules.detection_confidence_threshold ?? 75) / 100;
  const minSizePx = rules.min_defect_size_px ?? 120;
  const sensitivityOffset =
    rules.detection_sensitivity === 'high'
      ? -0.1
      : rules.detection_sensitivity === 'conservative'
        ? 0.08
        : 0;
  const effectiveMinConf = Math.max(0.1, Math.min(0.99, minConf + sensitivityOffset));
  const allowedSet = rules.allowed_defect_types
    ? new Set(rules.allowed_defect_types.map((t) => t.toLowerCase()))
    : null;

  const filteredDefects = rawDefects.filter((d) => {
    const scoreOrConf = d.confidence ?? d.anomaly_score ?? 1;
    if (scoreOrConf < effectiveMinConf) return false;
    if (typeof d.affected_area_px === 'number' && d.affected_area_px < minSizePx) return false;
    if (allowedSet && allowedSet.size > 0) {
      const normalized = d.defect_type.toLowerCase();
      const matched = Array.from(allowedSet).some(
        (allowed) => normalized.includes(allowed) || allowed.includes(normalized),
      );
      if (!matched && d.source !== 'anomaly_model') return false;
    }
    return true;
  });

  const penalties = rules.severity_penalties ?? DEFAULT_QUALITY_RULES.severity_penalties;
  const criticalTypeSet = new Set(
    (rules.critical_defect_types ?? ['crack', 'hairline crack', 'chip', 'missing component']).map(
      (t) => t.toLowerCase(),
    ),
  );
  const maxAcceptableRank = SEVERITY_RANK[rules.max_acceptable_severity ?? 'medium'];
  const maxPermittedCount = rules.max_permitted_defect_count ?? 2;

  let totalPenalty = 0;
  let hasCritical = false;
  let exceedsMaxSeverity = false;
  let hasUnresolvedAnomaly = false;

  for (const defect of filteredDefects) {
    totalPenalty += penalties[defect.severity] ?? 12;
    const isCriticalType = Array.from(criticalTypeSet).some((t) =>
      defect.defect_type.toLowerCase().includes(t),
    );
    if (defect.severity === 'critical' || isCriticalType) {
      hasCritical = true;
    }
    if (SEVERITY_RANK[defect.severity] > maxAcceptableRank) {
      exceedsMaxSeverity = true;
    }
    if (defect.source === 'anomaly_model') {
      hasUnresolvedAnomaly = true;
    }
  }

  const score = Math.max(0, Math.min(100, 100 - totalPenalty));
  let decision: Decision = 'PASS';
  if (
    (rules.critical_defect_forces_fail && hasCritical) ||
    score < rules.manual_review_min_score ||
    exceedsMaxSeverity ||
    filteredDefects.length > maxPermittedCount
  ) {
    decision = 'FAIL';
  } else if (
    (rules.unresolved_anomaly_forces_review && hasUnresolvedAnomaly) ||
    score < rules.pass_min_score
  ) {
    decision = 'MANUAL_REVIEW';
  }

  return { filteredDefects, score, decision };
}

/**
 * Deduplicates physical defects observed across multiple views of the same product
 * by matching defect category, severity, and quantized spatial region so the same
 * defect seen from two adjacent angles is not double-counted.
 */
function deduplicateDefectsAcrossViews(items: ImageInspectionItem[]): {
  deduplicated: Defect[];
  rawCount: number;
} {
  const seenSignatures = new Map<string, Defect>();
  let rawCount = 0;

  for (const item of items) {
    for (const defect of item.defects) {
      rawCount += 1;
      const cx = defect.bbox ? Math.round((defect.bbox.x + defect.bbox.width / 2) * 3) : -1;
      const cy = defect.bbox ? Math.round((defect.bbox.y + defect.bbox.height / 2) * 3) : -1;
      const sig = `${defect.defect_type.toLowerCase()}::${defect.severity}::${cx},${cy}`;

      const existing = seenSignatures.get(sig);
      if (!existing) {
        seenSignatures.set(sig, { ...defect });
      } else {
        // Keep highest confidence observed rather than naively averaging across views
        const bestConf =
          defect.confidence !== null && existing.confidence !== null
            ? Math.max(defect.confidence, existing.confidence)
            : (defect.confidence ?? existing.confidence);
        const bestAnomaly =
          defect.anomaly_score !== null && existing.anomaly_score !== null
            ? Math.max(defect.anomaly_score, existing.anomaly_score)
            : (defect.anomaly_score ?? existing.anomaly_score);
        seenSignatures.set(sig, {
          ...existing,
          confidence: bestConf,
          anomaly_score: bestAnomaly,
        });
      }
    }
  }

  return {
    deduplicated: Array.from(seenSignatures.values()),
    rawCount,
  };
}

function mergeExtractedMetadata(items: ImageInspectionItem[]): ImageExtractedMetadata {
  const barcodes = Array.from(
    new Set(items.flatMap((i) => i.extracted_metadata?.barcodes ?? [])),
  );
  const ocrSnippets = Array.from(
    new Set(items.flatMap((i) => i.extracted_metadata?.ocr_snippets ?? [])),
  );

  const firstProduct = items.find((i) => i.extracted_metadata?.product_code.value)?.extracted_metadata
    ?.product_code ?? {
    value: null,
    provenance: 'unavailable' as const,
    detail: 'Not reliably detected across uploaded images',
  };
  const firstSerial = items.find((i) => i.extracted_metadata?.serial_number.value)?.extracted_metadata
    ?.serial_number ?? {
    value: null,
    provenance: 'unavailable' as const,
    detail: 'Not reliably detected across uploaded images',
  };
  const firstBatch = items.find((i) => i.extracted_metadata?.batch_code.value)?.extracted_metadata
    ?.batch_code ?? {
    value: null,
    provenance: 'unavailable' as const,
    detail: 'Not reliably detected across uploaded images',
  };

  return {
    product_code: firstProduct,
    serial_number: firstSerial,
    batch_code: firstBatch,
    barcodes,
    ocr_snippets: ocrSnippets,
    product_marking: barcodes[0] ? `Barcode ${barcodes[0]}` : null,
  };
}

async function tryBackendInspectionForImage(
  file: File,
  metadata: ImageExtractedMetadata,
  source: 'upload' | 'webcam',
  signal?: AbortSignal,
): Promise<Inspection | null> {
  try {
    const accepted = await inspectionsApi.submit(
      {
        product_id: metadata.product_code.value ?? 'unclassified',
        image: file,
        serial_number: metadata.serial_number.value ?? undefined,
        barcode_value: metadata.barcodes[0] ?? undefined,
        captured_at: new Date().toISOString(),
        source,
      },
      { onUploadProgress: () => {}, signal },
    );

    const inspectionId = accepted.data.inspection_id;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (signal?.aborted) return null;
      const res = await inspectionsApi.getById(inspectionId, signal);
      if (res.data.status === 'completed') {
        return res.data;
      }
      if (res.data.status === 'failed') {
        throw new Error(res.data.model_summary?.warnings?.[0] ?? 'Backend inference failed.');
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1000));
    }
    throw new Error('Backend inspection polling timed out.');
  } catch (err) {
    // Network unreachable or 404/422 before backend is configured -> fall back cleanly
    if (err instanceof Error && (err.message.includes('Unable to reach') || err.name === 'ApiClientError')) {
      return null;
    }
    throw err;
  }
}

const COVERAGE_ORDER = [
  'Front View',
  'Back View',
  'Left Side',
  'Right Side',
  'Top View',
  'Bottom View',
] as const;

function buildHonestAngleCoverage(
  inspectedViewAngles: string[],
  matchedProduct: Product | null | undefined,
  nowIso: string,
): AngleCoverageEntry[] {
  const refs = matchedProduct?.reference_images ?? [];
  return COVERAGE_ORDER.map((angle) => {
    const matchedRef = refs.find(
      (r) => (r.angle_label ?? '').toLowerCase() === angle.toLowerCase(),
    );
    const wasInspected = inspectedViewAngles.some(
      (v) => v.toLowerCase() === angle.toLowerCase(),
    );
    return {
      angle,
      status: wasInspected ? 'inspected' : 'not_inspected',
      matched_reference_id: matchedRef?.reference_image_id ?? null,
      updated_at: wasInspected ? nowIso : null,
    };
  });
}

export async function runMultiImageInspectionPipeline(params: {
  files: File[];
  source: 'upload' | 'webcam';
  groupingMode: GroupingMode;
  isDemoSession: boolean;
  userId?: string;
  productProfile?: Product | null;
  activeViewAngle?: string;
  onProgress?: (progress: BatchInspectionProgress) => void;
  signal?: AbortSignal;
}): Promise<MultiImagePipelineResult> {
  const {
    files,
    source,
    groupingMode,
    isDemoSession,
    userId,
    productProfile,
    activeViewAngle,
    onProgress,
    signal,
  } = params;

  const activeRules = loadWorkspaceData(userId, isDemoSession).qualityRules ?? DEFAULT_QUALITY_RULES;
  const imageResults: ImageInspectionItem[] = [];
  let backendUsed = false;
  let failedImages = 0;

  // Process images in bounded chunks so large collections do not decode every full-res image at once
  for (let start = 0; start < files.length; start += DEFAULT_BATCH_CHUNK_SIZE) {
    if (signal?.aborted) {
      throw new Error('Inspection batch cancelled.');
    }

    const chunk = files.slice(start, start + DEFAULT_BATCH_CHUNK_SIZE);
    for (let offset = 0; offset < chunk.length; offset += 1) {
      const idx = start + offset;
      const file = chunk[offset];
      onProgress?.({
        completed: idx,
        total: files.length,
        currentFileName: file.name,
        percent: Math.round((idx / files.length) * 100),
      });

      const imageId = createId('img');
      try {
        const dataUrl = await fileToDataUrl(file);
        const dims = await loadImageDimensions(dataUrl);
        const extracted = await extractMetadataFromImage(file, dataUrl);

        let defects: Defect[] = [];
        let score: number | null = null;
        let decision: Decision | null = null;
        let backendRecord: Inspection | null = null;

        if (!isDemoSession) {
          backendRecord = await tryBackendInspectionForImage(file, extracted, source, signal);
          if (backendRecord) {
            backendUsed = true;
            defects = backendRecord.defects;
            score = backendRecord.quality_score;
            decision = backendRecord.decision;
          } else {
            // Honest local pre-check when FastAPI AI backend is not connected
            defects = [];
            score = null;
            decision = 'MANUAL_REVIEW';
          }
        } else {
          // Simulated demo inference across every image applying active quality & confidence rules
          await new Promise((resolve) => window.setTimeout(resolve, 140));
          const rawDemoDefects = buildSimulatedDemoDefects(file.name, idx);
          const evaluated = applyQualityRulesFilterAndScore(rawDemoDefects, activeRules);
          defects = evaluated.filteredDefects;
          score = evaluated.score;
          decision = evaluated.decision;
        }

        imageResults.push({
          image_id: backendRecord?.inspection_id ?? imageId,
          file_name: file.name,
          image_url: backendRecord?.image_url ?? dataUrl,
          width: dims.width,
          height: dims.height,
          file_size_bytes: file.size,
          status: 'completed',
          decision,
          quality_score: score,
          defects,
          extracted_metadata: backendRecord
            ? {
                ...extracted,
                product_code: backendRecord.product_code
                  ? { value: backendRecord.product_code, provenance: 'extracted' }
                  : extracted.product_code,
                serial_number: backendRecord.serial_number
                  ? { value: backendRecord.serial_number, provenance: 'extracted' }
                  : extracted.serial_number,
                batch_code: backendRecord.batch_code
                  ? { value: backendRecord.batch_code, provenance: 'extracted' }
                  : extracted.batch_code,
              }
            : extracted,
          view_label: `View ${idx + 1}`,
        });
      } catch (err) {
        failedImages += 1;
        imageResults.push({
          image_id: imageId,
          file_name: file.name,
          image_url: '',
          width: 0,
          height: 0,
          file_size_bytes: file.size,
          status: 'failed',
          error_message: err instanceof Error ? err.message : `Failed to process ${file.name}.`,
          decision: null,
          quality_score: null,
          defects: [],
          view_label: `View ${idx + 1}`,
        });
      }
    }
  }

  onProgress?.({
    completed: files.length,
    total: files.length,
    currentFileName: 'Finalizing summary...',
    percent: 100,
  });

  const nowIso = new Date().toISOString();
  const createdInspections: Inspection[] = [];

  if (groupingMode === 'single_product') {
    const completedItems = imageResults.filter((img) => img.status === 'completed');
    const { deduplicated, rawCount } = deduplicateDefectsAcrossViews(completedItems);
    const mergedMeta = mergeExtractedMetadata(completedItems);

    let overallScore: number | null = null;
    let overallDecision: Decision | null = 'MANUAL_REVIEW';

    if (isDemoSession || backendUsed) {
      if (completedItems.length > 0) {
        const computed = applyQualityRulesFilterAndScore(deduplicated, activeRules);
        overallScore = computed.score;
        overallDecision = computed.decision;
      }
    }

    const primaryBackendId =
      backendUsed && completedItems.length === 1 ? completedItems[0].image_id : createId('insp');

    const angleList = [
      activeViewAngle ?? (source === 'webcam' ? 'Front View' : 'Front View'),
    ];
    const angleCoverage = buildHonestAngleCoverage(angleList, productProfile, nowIso);
    const matchedRef = (productProfile?.reference_images ?? []).find(
      (r) => (r.angle_label ?? '').toLowerCase() === angleList[0].toLowerCase(),
    );

    const resolvedProductId =
      productProfile?.product_id ?? mergedMeta.product_code.value ?? 'unavailable';
    const resolvedProductCode =
      mergedMeta.product_code.value ?? productProfile?.product_code ?? null;
    const resolvedProductName =
      productProfile?.name ??
      (mergedMeta.product_code.value
        ? `Detected Product (${mergedMeta.product_code.value})`
        : null);

    const combinedInspection: Inspection = {
      inspection_id: primaryBackendId,
      product_id: resolvedProductId,
      matched_product_id: productProfile?.product_id ?? null,
      matched_reference_view: matchedRef?.angle_label ?? angleList[0],
      angle_coverage: angleCoverage,
      product_code: resolvedProductCode,
      product_name: resolvedProductName,
      batch_id: mergedMeta.batch_code.value,
      batch_code: mergedMeta.batch_code.value,
      serial_number: mergedMeta.serial_number.value,
      barcode_value: mergedMeta.barcodes[0] ?? null,
      source,
      status: completedItems.length > 0 ? 'completed' : 'failed',
      decision: overallDecision,
      quality_score: overallScore,
      quality_rule_version: activeRules.version ?? 'v1',
      defects: deduplicated,
      image_url: completedItems[0]?.image_url ?? null,
      image_count: imageResults.length,
      grouping_mode: 'single_product',
      images: imageResults,
      extracted_metadata: mergedMeta,
      deduplicated_defect_count: deduplicated.length,
      raw_defect_detections: rawCount,
      is_demo: isDemoSession,
      model_summary: isDemoSession
        ? {
            model_name: 'INSPECTRA Demo Vision (Simulated)',
            model_version: 'demo-sandbox',
            inference_status: 'simulated',
            warnings: ['Demo Mode: Simulated multi-view defect detection — not live factory AI inference.'],
          }
        : backendUsed
          ? {
              model_name: 'YOLO + PatchCore',
              model_version: 'v1',
              inference_status: 'success',
              warnings: [],
            }
          : {
              model_name: 'Local Pre-Check (AI Backend Offline)',
              model_version: 'client-v1',
              inference_status: 'backend_unavailable',
              warnings: [
                'FastAPI AI inference backend is not running. Barcode detection and image validation ran locally; connect the backend AI engine for automated surface defect inference and OCR.',
              ],
            },
      created_at: nowIso,
      completed_at: nowIso,
      review_state: 'pending',
    };

    appendWorkspaceInspection(userId, isDemoSession, combinedInspection);
    createdInspections.push(combinedInspection);
  } else {
    for (const item of imageResults) {
      const meta = item.extracted_metadata;
      const angleLabel = activeViewAngle ?? item.view_label ?? 'Front View';
      const angleCoverage = buildHonestAngleCoverage([angleLabel], productProfile, nowIso);
      const singleInspection: Inspection = {
        inspection_id: backendUsed ? item.image_id : createId('insp'),
        product_id: productProfile?.product_id ?? meta?.product_code.value ?? 'unavailable',
        matched_product_id: productProfile?.product_id ?? null,
        matched_reference_view: angleLabel,
        angle_coverage: angleCoverage,
        product_code: meta?.product_code.value ?? productProfile?.product_code ?? null,
        product_name:
          productProfile?.name ??
          (meta?.product_code.value
            ? `Detected Product (${meta.product_code.value})`
            : null),
        batch_id: meta?.batch_code.value ?? null,
        batch_code: meta?.batch_code.value ?? null,
        serial_number: meta?.serial_number.value ?? null,
        barcode_value: meta?.barcodes[0] ?? null,
        source,
        status: item.status,
        decision: item.decision,
        quality_score: item.quality_score,
        defects: item.defects,
        image_url: item.image_url || null,
        image_count: 1,
        grouping_mode: 'separate_products',
        images: [item],
        extracted_metadata: meta,
        deduplicated_defect_count: item.defects.length,
        raw_defect_detections: item.defects.length,
        is_demo: isDemoSession,
        model_summary: isDemoSession
          ? {
              model_name: 'INSPECTRA Demo Vision (Simulated)',
              model_version: 'demo-sandbox',
              inference_status: 'simulated',
              warnings: ['Demo Mode: Simulated inspection result.'],
            }
          : backendUsed
            ? {
                model_name: 'YOLO + PatchCore',
                model_version: 'v1',
                inference_status: 'success',
                warnings: [],
              }
            : {
                model_name: 'Local Pre-Check (AI Backend Offline)',
                model_version: 'client-v1',
                inference_status: 'backend_unavailable',
                warnings: [
                  'FastAPI AI inference backend is not running. Connect the backend AI engine for automated defect detection.',
                ],
              },
        created_at: nowIso,
        completed_at: nowIso,
        review_state: 'pending',
      };

      appendWorkspaceInspection(userId, isDemoSession, singleInspection);
      createdInspections.push(singleInspection);
    }
  }

  return {
    inspections: createdInspections,
    totalImages: files.length,
    failedImages,
    backendUsed,
  };
}
