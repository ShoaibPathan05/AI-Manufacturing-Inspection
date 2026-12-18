import type { BBox } from '@/types';

export interface FrameQualityMetrics {
  meanLuminance: number;
  sharpnessScore: number;
  isAcceptable: boolean;
  rejectionReason: string | null;
  signature: number[];
  hasProduct: boolean;
  detectedBBox: BBox | null;
  estimatedViewAngle: string;
}

export type TrackingStage =
  | 'idle'
  | 'waiting_for_product'
  | 'product_detected'
  | 'tracking_product'
  | 'analysing_references'
  | 'detecting_defects'
  | 'calculating_score'
  | 'inspection_complete'
  | 'backend_unavailable';

export interface ProductTrackerState {
  stage: TrackingStage;
  activeTrackId: string | null;
  inspectedCount: number;
  droppedFrames: number;
  lastInspectedSignature: number[] | null;
  previousSignature: number[] | null;
  backgroundSignature: number[] | null;
  stableFramesCount: number;
  bestFrameBlob: Blob | null;
  bestFrameSharpness: number;
  bestFrameViewAngle: string;
  cooldownUntilMs: number;
}

export function createInitialTrackerState(): ProductTrackerState {
  return {
    stage: 'idle',
    activeTrackId: null,
    inspectedCount: 0,
    droppedFrames: 0,
    lastInspectedSignature: null,
    previousSignature: null,
    backgroundSignature: null,
    stableFramesCount: 0,
    bestFrameBlob: null,
    bestFrameSharpness: 0,
    bestFrameViewAngle: 'Front View',
    cooldownUntilMs: 0,
  };
}

function estimateAngleLabel(bbox: BBox | null): string {
  if (!bbox) return 'Front View';
  const fillArea = bbox.width * bbox.height;
  if (fillArea > 0.42) return 'Close-Up';
  const aspect = bbox.width / Math.max(0.05, bbox.height);
  if (aspect >= 0.85 && aspect <= 1.2) return 'Top View';
  if (aspect > 1.25) return 'Left Side';
  return 'Front View';
}

/**
 * Computes luminance, gradient sharpness, foreground object bounding box,
 * orientation estimate, and an 8x8 center-ROI perceptual signature
 * without blocking the UI thread.
 */
export function analyzeVideoFrame(
  video: HTMLVideoElement,
  analysisCanvas: HTMLCanvasElement,
  backgroundSignature?: number[] | null,
): FrameQualityMetrics | null {
  if (!video.videoWidth || !video.videoHeight || video.readyState < 2) {
    return null;
  }

  const w = 64;
  const h = 48;
  analysisCanvas.width = w;
  analysisCanvas.height = h;
  const ctx = analysisCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const gray = new Float32Array(w * h);
  let luminanceSum = 0;

  for (let i = 0; i < w * h; i += 1) {
    const idx = i * 4;
    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    gray[i] = lum;
    luminanceSum += lum;
  }

  const meanLuminance = luminanceSum / (w * h);

  // Edge gradient sharpness & active foreground bounding box estimation
  let edgeSum = 0;
  let edgeCount = 0;
  let minBx = 8;
  let minBy = 8;
  let maxBx = -1;
  let maxBy = -1;

  const signature: number[] = [];
  const blockW = 6;
  const blockH = 4;
  let activeBlocks = 0;

  for (let by = 0; by < 8; by += 1) {
    for (let bx = 0; bx < 8; bx += 1) {
      let sum = 0;
      let count = 0;
      const startX = 8 + bx * blockW;
      const startY = 8 + by * blockH;
      for (let py = startY; py < startY + blockH; py += 1) {
        for (let px = startX; px < startX + blockW; px += 1) {
          sum += gray[py * w + px];
          count += 1;
        }
      }
      const blockAvg = count > 0 ? sum / count : 0;
      const sigIdx = by * 8 + bx;
      signature.push(blockAvg);

      // Foreground vs learned background or scene mean contrast
      const refLum = backgroundSignature?.[sigIdx] ?? meanLuminance;
      if (Math.abs(blockAvg - refLum) > 14) {
        activeBlocks += 1;
        if (bx < minBx) minBx = bx;
        if (by < minBy) minBy = by;
        if (bx > maxBx) maxBx = bx;
        if (by > maxBy) maxBy = by;
      }
    }
  }

  for (let y = 6; y < h - 6; y += 1) {
    for (let x = 8; x < w - 8; x += 1) {
      const gx = Math.abs(gray[y * w + x + 1] - gray[y * w + x - 1]);
      const gy = Math.abs(gray[(y + 1) * w + x] - gray[(y - 1) * w + x]);
      edgeSum += gx + gy;
      edgeCount += 1;
    }
  }
  const sharpnessScore = edgeCount > 0 ? edgeSum / edgeCount : 0;

  const hasProduct = sharpnessScore >= 4.2 && (activeBlocks >= 4 || sharpnessScore >= 9.0);

  let detectedBBox: BBox | null = null;
  if (hasProduct) {
    if (maxBx >= minBx && maxBy >= minBy) {
      const x = (8 + minBx * blockW) / w;
      const y = (8 + minBy * blockH) / h;
      const width = Math.max(0.18, ((maxBx - minBx + 1) * blockW) / w);
      const height = Math.max(0.18, ((maxBy - minBy + 1) * blockH) / h);
      detectedBBox = {
        x: Math.max(0.06, Math.min(0.8, x)),
        y: Math.max(0.06, Math.min(0.8, y)),
        width: Math.min(0.88, width),
        height: Math.min(0.88, height),
      };
    } else {
      detectedBBox = { x: 0.22, y: 0.16, width: 0.56, height: 0.68 };
    }
  }

  let rejectionReason: string | null = null;
  if (meanLuminance < 18) {
    rejectionReason = 'Frame too dark — improve station lighting';
  } else if (meanLuminance > 246) {
    rejectionReason = 'Frame overexposed — reduce glare';
  } else if (sharpnessScore < 4.0) {
    rejectionReason = 'Frame motion-blurred or out of focus';
  }

  return {
    meanLuminance,
    sharpnessScore,
    isAcceptable: rejectionReason === null,
    rejectionReason,
    signature,
    hasProduct,
    detectedBBox,
    estimatedViewAngle: estimateAngleLabel(detectedBBox),
  };
}

export function signatureDistance(a: number[] | null, b: number[] | null): number {
  if (!a || !b || a.length !== b.length) return 999;
  let total = 0;
  for (let i = 0; i < a.length; i += 1) {
    total += Math.abs(a[i] - b[i]);
  }
  return total / a.length;
}

export async function captureHighResBlob(video: HTMLVideoElement): Promise<Blob | null> {
  if (!video.videoWidth || !video.videoHeight) return null;
  const maxWidth = 1280;
  const scale = Math.min(1, maxWidth / video.videoWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.9);
  });
}
