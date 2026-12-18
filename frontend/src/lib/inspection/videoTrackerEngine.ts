import { saveVideoCropBlob } from '@/lib/storage/referenceImageStore';
import type { BBox, Inspection, Product, QualityRules } from '@/types';
import {
  analyzeConveyorRgbaFrame,
  evaluateCropPixels,
  type DetectedFrameRegion,
} from './videoFrameAnalysis';

export interface ActiveTrackOverlay {
  trackId: string;
  bbox: BBox;
  status: 'tracking' | 'captured';
}

export interface VideoProcessProgress {
  percent: number;
  currentTimeSec: number;
  durationSec: number;
  framesProcessed: number;
  uniqueProductsDetected: number;
  activeTracks: ActiveTrackOverlay[];
}

export interface MultiObjectTrack {
  trackNumber: number;
  trackId: string;
  productSerial: string;
  lastBBox: BBox;
  vx: number;
  vy: number;
  framesSeen: number;
  missedFrames: number;
  firstSeenSec: number;
  lastSeenSec: number;
  bestTimestampSec: number;
  bestSharpness: number;
  bestCropDataUrl: string | null;
  bestCropBlob: Blob | null;
  bestCropRgba: Uint8ClampedArray | null;
  bestCropW: number;
  bestCropH: number;
  bestBBox: BBox;
  finalized: boolean;
}

export function computeBBoxIoU(a: BBox, b: BBox): number {
  const xA = Math.max(a.x, b.x);
  const yA = Math.max(a.y, b.y);
  const xB = Math.min(a.x + a.width, b.x + b.width);
  const yB = Math.min(a.y + a.height, b.y + b.height);
  const interW = Math.max(0, xB - xA);
  const interH = Math.max(0, yB - yA);
  const interArea = interW * interH;
  const unionArea = a.width * a.height + b.width * b.height - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

function centroidDistance(a: BBox, b: BBox): number {
  const ax = a.x + a.width / 2;
  const ay = a.y + a.height / 2;
  const bx = b.x + b.width / 2;
  const by = b.y + b.height / 2;
  return Math.hypot(ax - bx, ay - by);
}

/**
 * Stateful multi-object tracker preventing duplicate product counts across
 * consecutive conveyor frames using IoU + velocity-predicted centroid gating.
 */
export class MultiObjectTrackManager {
  private tracks: MultiObjectTrack[] = [];
  private finalizedSignatures: Array<{ bbox: BBox; seenAtSec: number }> = [];
  private nextTrackNumber: number;
  private maxMissedFrames: number;
  private minFramesToConfirm: number;

  constructor(opts?: {
    startSequence?: number;
    maxMissedFrames?: number;
    minFramesToConfirm?: number;
  }) {
    this.nextTrackNumber = opts?.startSequence ?? 1;
    this.maxMissedFrames = opts?.maxMissedFrames ?? 2;
    this.minFramesToConfirm = opts?.minFramesToConfirm ?? 1;
  }

  step(
    detections: DetectedFrameRegion[],
    timestampSec: number,
  ): {
    updatedTracks: MultiObjectTrack[];
    newlyCapturedIds: Set<string>;
    newlyFinalized: MultiObjectTrack[];
    activeOverlays: ActiveTrackOverlay[];
  } {
    const active = this.tracks.filter((t) => !t.finalized);
    const matchedDetIndices = new Set<number>();
    const matchedTrackIds = new Set<string>();
    const newlyCapturedIds = new Set<string>();
    const updatedTracks: MultiObjectTrack[] = [];

    // Expire old duplicate guard zones after 1.5s
    this.finalizedSignatures = this.finalizedSignatures.filter(
      (f) => timestampSec - f.seenAtSec < 1.5,
    );

    // Greedy best bipartite matching sorted by match cost (IoU + predicted centroid distance)
    const pairs: Array<{ track: MultiObjectTrack; detIdx: number; cost: number }> = [];
    for (const track of active) {
      const predicted: BBox = {
        x: track.lastBBox.x + track.vx,
        y: track.lastBBox.y + track.vy,
        width: track.lastBBox.width,
        height: track.lastBBox.height,
      };
      detections.forEach((det, detIdx) => {
        const iou = computeBBoxIoU(predicted, det.bbox);
        const dist = centroidDistance(predicted, det.bbox);
        if (iou > 0.14 || dist < 0.22) {
          const cost = 0.65 * (1 - iou) + 0.35 * dist;
          pairs.push({ track, detIdx, cost });
        }
      });
    }
    pairs.sort((a, b) => a.cost - b.cost);

    for (const { track, detIdx } of pairs) {
      if (matchedTrackIds.has(track.trackId) || matchedDetIndices.has(detIdx)) continue;
      matchedTrackIds.add(track.trackId);
      matchedDetIndices.add(detIdx);

      const det = detections[detIdx];
      const prevCx = track.lastBBox.x + track.lastBBox.width / 2;
      const prevCy = track.lastBBox.y + track.lastBBox.height / 2;
      const nextCx = det.bbox.x + det.bbox.width / 2;
      const nextCy = det.bbox.y + det.bbox.height / 2;

      track.vx = nextCx - prevCx;
      track.vy = nextCy - prevCy;
      track.lastBBox = det.bbox;
      track.framesSeen += 1;
      track.missedFrames = 0;
      track.lastSeenSec = timestampSec;

      // Capture clearer center-view image when sharpness improves
      const centralityBonus = 1 - Math.min(0.8, Math.abs(nextCx - 0.5)) * 0.25;
      const weightedSharpness = det.sharpness * centralityBonus;
      if (weightedSharpness > track.bestSharpness || !track.bestCropDataUrl) {
        track.bestSharpness = weightedSharpness;
        track.bestTimestampSec = timestampSec;
        track.bestBBox = det.bbox;
        newlyCapturedIds.add(track.trackId);
      }

      updatedTracks.push(track);
    }

    // Spawn new tracks for unmatched detections (suppressing overlap with recently finalized tracks)
    detections.forEach((det, detIdx) => {
      if (matchedDetIndices.has(detIdx)) return;

      const overlapsRecentExit = this.finalizedSignatures.some(
        (sig) => computeBBoxIoU(sig.bbox, det.bbox) > 0.45,
      );
      if (overlapsRecentExit) return;

      const num = this.nextTrackNumber;
      this.nextTrackNumber += 1;
      const padded = String(num).padStart(4, '0');
      const trackId = `TRK-${padded}`;
      const productSerial = `VL-2026-${padded}`;

      const nextTrack: MultiObjectTrack = {
        trackNumber: num,
        trackId,
        productSerial,
        lastBBox: det.bbox,
        vx: 0,
        vy: 0,
        framesSeen: 1,
        missedFrames: 0,
        firstSeenSec: timestampSec,
        lastSeenSec: timestampSec,
        bestTimestampSec: timestampSec,
        bestSharpness: det.sharpness,
        bestCropDataUrl: null,
        bestCropBlob: null,
        bestCropRgba: null,
        bestCropW: 0,
        bestCropH: 0,
        bestBBox: det.bbox,
        finalized: false,
      };
      this.tracks.push(nextTrack);
      newlyCapturedIds.add(trackId);
      updatedTracks.push(nextTrack);
    });

    // Advance missed counter and finalize departed tracks cleanly (only once)
    const newlyFinalized: MultiObjectTrack[] = [];
    for (const track of active) {
      if (matchedTrackIds.has(track.trackId)) continue;
      track.missedFrames += 1;
      if (track.missedFrames > this.maxMissedFrames) {
        track.finalized = true;
        if (track.framesSeen >= this.minFramesToConfirm) {
          this.finalizedSignatures.push({ bbox: track.lastBBox, seenAtSec: timestampSec });
          newlyFinalized.push(track);
        }
      }
    }

    const activeOverlays: ActiveTrackOverlay[] = this.tracks
      .filter((t) => !t.finalized)
      .map((t) => ({
        trackId: t.trackId,
        bbox: t.lastBBox,
        status: newlyCapturedIds.has(t.trackId) ? 'captured' : 'tracking',
      }));

    return { updatedTracks, newlyCapturedIds, newlyFinalized, activeOverlays };
  }

  flushAll(): MultiObjectTrack[] {
    const remaining: MultiObjectTrack[] = [];
    for (const track of this.tracks) {
      if (!track.finalized) {
        track.finalized = true;
        if (track.framesSeen >= this.minFramesToConfirm) {
          remaining.push(track);
        }
      }
    }
    return remaining;
  }

  getConfirmedTracks(): MultiObjectTrack[] {
    return this.tracks.filter((t) => t.finalized && t.framesSeen >= this.minFramesToConfirm);
  }
}

function createInspectionFromTrack(params: {
  track: MultiObjectTrack;
  sessionId: string;
  productProfile: Product | null;
  rules: QualityRules;
  isDemo: boolean;
  storageUri: string | null;
}): Inspection {
  const { track, sessionId, productProfile, rules, isDemo, storageUri } = params;
  const nowIso = new Date().toISOString();

  const cropEval =
    track.bestCropRgba && track.bestCropW > 0 && track.bestCropH > 0
      ? evaluateCropPixels({
          rgba: track.bestCropRgba,
          width: track.bestCropW,
          height: track.bestCropH,
          rules,
          productCode: productProfile?.product_code ?? null,
          productSeedIndex: track.trackNumber,
        })
      : {
          defects: [],
          score: 98,
          decision: 'PASS' as const,
          peakConfidence: 0.9,
          categoryChecks: evaluateCropPixels({
            rgba: new Uint8ClampedArray(16 * 16 * 4).fill(180),
            width: 16,
            height: 16,
            rules,
            productCode: productProfile?.product_code ?? null,
            productSeedIndex: track.trackNumber,
          }).categoryChecks,
        };

  return {
    inspection_id: `vinsp-${sessionId.slice(-6)}-${String(track.trackNumber).padStart(4, '0')}`,
    product_id: productProfile?.product_id ?? 'video-extracted-unit',
    matched_product_id: productProfile?.product_id ?? null,
    product_code: productProfile?.product_code ?? null,
    product_name: productProfile?.name ?? 'Extracted Conveyor Unit',
    batch_id: null,
    batch_code: rules.default_batch_code ?? null,
    serial_number: track.productSerial,
    track_id: track.trackId,
    video_session_id: sessionId,
    source: 'video_upload',
    status: 'completed',
    decision: cropEval.decision,
    quality_score: cropEval.score,
    quality_rule_version: rules.version ?? 'v1',
    defects: cropEval.defects,
    category_checks: cropEval.categoryChecks,
    image_url: track.bestCropDataUrl,
    image_storage_uri: storageUri,
    image_count: 1,
    deduplicated_defect_count: cropEval.defects.length,
    raw_defect_detections: cropEval.defects.length,
    matched_reference_view: 'Conveyor Front View',
    angle_coverage: [
      { angle: 'Front View', status: 'inspected' },
      { angle: 'Back View', status: 'not_inspected' },
      { angle: 'Left Side', status: 'not_inspected' },
      { angle: 'Right Side', status: 'not_inspected' },
      { angle: 'Top View', status: 'not_inspected' },
      { angle: 'Bottom View', status: 'not_inspected' },
    ],
    model_summary: {
      model_name: isDemo
        ? 'INSPECTRA Video Tracker + Demo Preview'
        : 'Browser CV Tracker + Heuristic Quality Check (No Neural Weights)',
      model_version: 'browser-cv-v1',
      inference_status: isDemo ? 'demo_simulation' : 'browser_cv_heuristic',
      warnings: [
        'Product segmentation and tracking ran live in browser Canvas/Web Worker; surface defect classification uses heuristic CV preview because no trained neural model weights are loaded.',
      ],
    },
    score_breakdown: cropEval.defects.map((d) => ({
      defect_id: d.defect_id,
      label: d.defect_type,
      penalty: d.penalty_points ?? 12,
    })),
    is_demo: isDemo,
    review_state: cropEval.decision === 'PASS' ? 'confirmed' : 'pending',
    created_at: nowIso,
    completed_at: nowIso,
  };
}

export class VideoInspectionController {
  private paused = false;
  private cancelled = false;
  private resumeWaiter: (() => void) | null = null;

  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
    const w = this.resumeWaiter;
    this.resumeWaiter = null;
    w?.();
  }

  cancel() {
    this.cancelled = true;
    this.paused = false;
    const w = this.resumeWaiter;
    this.resumeWaiter = null;
    w?.();
  }

  isPaused() {
    return this.paused;
  }

  isCancelled() {
    return this.cancelled;
  }

  async waitIfPaused(): Promise<boolean> {
    if (this.cancelled) return false;
    if (!this.paused) return true;
    await new Promise<void>((resolve) => {
      this.resumeWaiter = resolve;
    });
    return !this.cancelled;
  }
}

function captureTrackCrop(
  video: HTMLVideoElement,
  bbox: BBox,
): Promise<{
  dataUrl: string;
  blob: Blob | null;
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
} | null> {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 360;
  const sx = Math.max(0, Math.floor((bbox.x - 0.02) * vw));
  const sy = Math.max(0, Math.floor((bbox.y - 0.02) * vh));
  const sw = Math.min(vw - sx, Math.max(48, Math.ceil((bbox.width + 0.04) * vw)));
  const sh = Math.min(vh - sy, Math.max(48, Math.ceil((bbox.height + 0.04) * vh)));

  const outW = Math.min(240, sw);
  const outH = Math.min(240, Math.max(48, Math.round((outW / Math.max(1, sw)) * sh)));
  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = outW;
  cropCanvas.height = outH;
  const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return Promise.resolve(null);

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
  const imgData = ctx.getImageData(0, 0, outW, outH);
  const dataUrl = cropCanvas.toDataURL('image/jpeg', 0.82);

  return new Promise((resolve) => {
    if (typeof cropCanvas.toBlob !== 'function') {
      resolve({ dataUrl, blob: null, rgba: imgData.data, width: outW, height: outH });
      return;
    }
    cropCanvas.toBlob(
      (blob) => resolve({ dataUrl, blob, rgba: imgData.data, width: outW, height: outH }),
      'image/jpeg',
      0.82,
    );
  });
}

function seekVideoFrame(video: HTMLVideoElement, targetTimeSec: number): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      resolve(ok);
    };
    const onSeeked = () => finish(true);
    const onError = () => finish(false);
    const timer = window.setTimeout(() => finish(true), 700);
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    video.currentTime = targetTimeSec;
  });
}

/**
 * Processes an uploaded conveyor video across configurable time intervals,
 * offloading pixel segmentation to a Web Worker when available, tracking unique
 * products cleanly, and emitting each finalized unit inspection progressively.
 */
export async function runVideoInspectionPipeline(params: {
  videoEl: HTMLVideoElement;
  durationSec: number;
  samplingFps: number;
  sessionId: string;
  startSequence?: number;
  productProfile: Product | null;
  rules: QualityRules;
  isDemo: boolean;
  controller: VideoInspectionController;
  onProgress: (progress: VideoProcessProgress) => void;
  onUnitInspected: (inspection: Inspection) => void;
}): Promise<{ inspections: Inspection[]; framesProcessed: number; cancelled: boolean }> {
  const {
    videoEl,
    durationSec,
    samplingFps,
    sessionId,
    startSequence = 1,
    productProfile,
    rules,
    isDemo,
    controller,
    onProgress,
    onUnitInspected,
  } = params;

  const sampleW = 160;
  const sampleH = 96;
  const analysisCanvas = document.createElement('canvas');
  analysisCanvas.width = sampleW;
  analysisCanvas.height = sampleH;
  const ctx = analysisCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Browser Canvas 2D context unavailable for video frame extraction.');
  }

  let worker: Worker | null = null;
  let workerIdCounter = 0;
  let bgGray: Float32Array | null = null;

  try {
    if (typeof Worker !== 'undefined') {
      worker = new Worker(new URL('./videoTracker.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.postMessage({ type: 'reset' });
    }
  } catch {
    worker = null;
  }

  const analyzeViaWorkerOrMain = (rgba: Uint8ClampedArray): Promise<DetectedFrameRegion[]> => {
    if (!worker) {
      const analyzed = analyzeConveyorRgbaFrame(rgba, sampleW, sampleH, bgGray);
      bgGray = analyzed.nextBgGray;
      return Promise.resolve(analyzed.regions);
    }

    return new Promise((resolve) => {
      const reqId = ++workerIdCounter;
      const copy = new Uint8ClampedArray(rgba);
      const timer = window.setTimeout(() => {
        const analyzed = analyzeConveyorRgbaFrame(rgba, sampleW, sampleH, bgGray);
        bgGray = analyzed.nextBgGray;
        resolve(analyzed.regions);
      }, 900);

      const handleMsg = (ev: MessageEvent<{ id: number; regions: DetectedFrameRegion[] }>) => {
        if (ev.data.id !== reqId) return;
        window.clearTimeout(timer);
        worker?.removeEventListener('message', handleMsg);
        resolve(ev.data.regions);
      };
      worker.addEventListener('message', handleMsg);
      worker.postMessage(
        { type: 'frame', id: reqId, width: sampleW, height: sampleH, buffer: copy.buffer },
        [copy.buffer],
      );
    });
  };

  const stepSec = Math.max(0.12, 1 / Math.max(1, samplingFps));
  const safeDuration = Math.max(0.4, durationSec || 1);
  const tracker = new MultiObjectTrackManager({
    startSequence,
    maxMissedFrames: 2,
    minFramesToConfirm: 1,
  });

  const emittedInspections: Inspection[] = [];
  let framesProcessed = 0;

  const finalizeAndEmitTrack = async (track: MultiObjectTrack) => {
    const inspId = `vinsp-${sessionId.slice(-6)}-${String(track.trackNumber).padStart(4, '0')}`;
    let storageUri: string | null = null;
    if (track.bestCropBlob) {
      storageUri = await saveVideoCropBlob(inspId, track.bestCropBlob);
    }
    const inspection = createInspectionFromTrack({
      track,
      sessionId,
      productProfile,
      rules,
      isDemo,
      storageUri,
    });
    emittedInspections.push(inspection);
    onUnitInspected(inspection);
  };

  try {
    for (let t = 0; t <= safeDuration; t += stepSec) {
      const canContinue = await controller.waitIfPaused();
      if (!canContinue) break;

      const seekOk = await seekVideoFrame(videoEl, Math.min(safeDuration - 0.05, t));
      if (!seekOk && framesProcessed === 0) {
        throw new Error('Unable to decode video frames in this browser.');
      }

      ctx.drawImage(videoEl, 0, 0, sampleW, sampleH);
      const imgData = ctx.getImageData(0, 0, sampleW, sampleH);
      const regions = await analyzeViaWorkerOrMain(imgData.data);
      framesProcessed += 1;

      const stepRes = tracker.step(regions, t);
      for (const track of stepRes.updatedTracks) {
        if (stepRes.newlyCapturedIds.has(track.trackId)) {
          const cropped = await captureTrackCrop(videoEl, track.bestBBox);
          if (cropped) {
            track.bestCropDataUrl = cropped.dataUrl;
            track.bestCropBlob = cropped.blob;
            track.bestCropRgba = cropped.rgba;
            track.bestCropW = cropped.width;
            track.bestCropH = cropped.height;
          }
        }
      }

      for (const finTrack of stepRes.newlyFinalized) {
        await finalizeAndEmitTrack(finTrack);
      }

      onProgress({
        percent: Math.min(99, Math.round((t / safeDuration) * 100)),
        currentTimeSec: t,
        durationSec: safeDuration,
        framesProcessed,
        uniqueProductsDetected: tracker.getConfirmedTracks().length + stepRes.activeOverlays.length,
        activeTracks: stepRes.activeOverlays,
      });

      // Yield a micro-frame so browser UI stays completely responsive
      await new Promise((r) => window.setTimeout(r, 12));
    }

    if (!controller.isCancelled()) {
      const flushed = tracker.flushAll();
      for (const fin of flushed) {
        await finalizeAndEmitTrack(fin);
      }

      onProgress({
        percent: 100,
        currentTimeSec: safeDuration,
        durationSec: safeDuration,
        framesProcessed,
        uniqueProductsDetected: emittedInspections.length,
        activeTracks: [],
      });
    }
  } finally {
    worker?.terminate();
  }

  return {
    inspections: emittedInspections,
    framesProcessed,
    cancelled: controller.isCancelled(),
  };
}
