import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { VideoDropzone } from '@/components/inspection';
import { LoginPage } from '@/features/auth/LoginPage';
import { HomePage } from '@/features/home/HomePage';
import { computeRealQualityAnalytics } from '@/lib/analytics/analyticsEngine';
import { computeReconciledTotals } from '@/lib/analytics/inspectionMetrics';
import { analyzeConveyorRgbaFrame, evaluateCropPixels } from '@/lib/inspection/videoFrameAnalysis';
import { MultiObjectTrackManager } from '@/lib/inspection/videoTrackerEngine';
import { buildInspectraReportPdfBlob } from '@/lib/reports/pdfReportBuilder';
import {
  appendWorkspaceInspection,
  computeWorkspaceOverview,
  DEFAULT_QUALITY_RULES,
  deleteWorkspaceInspection,
  deleteWorkspaceVideoSession,
  loadWorkspaceData,
  saveWorkspaceData,
  createEmptyWorkspace,
  upsertVideoInspectionSession,
} from '@/lib/workspace/workspaceStore';
import type { Inspection } from '@/types';

function renderWithRouter(el: React.ReactElement, route = '/') {
  return render(
    <MemoryRouter
      initialEntries={[route]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AppProviders>
        <Routes>
          <Route path="/" element={el} />
          <Route path="/login" element={el} />
          <Route path="*" element={el} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  );
}

function makeFakeUnit(params: {
  id: string;
  sessionId: string;
  decision: Inspection['decision'];
  score: number;
  defectType?: string;
}): Inspection {
  return {
    inspection_id: params.id,
    product_id: 'prod-video-1',
    product_code: 'SKU-409',
    product_name: '10ml Amber Borosilicate Vial',
    batch_id: null,
    serial_number: `VL-2026-${params.id.slice(-4)}`,
    video_session_id: params.sessionId,
    source: 'video_upload',
    status: 'completed',
    decision: params.decision,
    quality_score: params.score,
    defects: params.defectType
      ? [
          {
            defect_id: `d-${params.id}`,
            defect_type: params.defectType,
            source: 'known_model',
            severity: params.decision === 'FAIL' ? 'critical' : 'medium',
            confidence: 0.89,
            anomaly_score: null,
            bbox: { x: 0.35, y: 0.35, width: 0.2, height: 0.15 },
            affected_area_px: 840,
            affected_area_ratio: 0.02,
            affected_area_mm2: null,
            penalty_points: 28,
          },
        ]
      : [],
    image_url: 'data:image/jpeg;base64,/9j/4AAQ',
    created_at: '2026-12-19T02:10:00Z',
    completed_at: '2026-12-19T02:10:00Z',
  };
}

describe('Video-Based Intelligent Quality Inspection System', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tracks moving conveyor objects across consecutive frames without duplicate counting (10 & 100 unit simulations)', () => {
    // 10 unique products each moving cleanly across 4 consecutive frames (40 total frame sightings -> 10 tracks)
    const tracker10 = new MultiObjectTrackManager({ maxMissedFrames: 1, minFramesToConfirm: 2 });
    for (let p = 0; p < 10; p += 1) {
      const baseTime = p * 2.0;
      for (let f = 0; f < 4; f += 1) {
        const xPos = 0.1 + f * 0.18;
        tracker10.step(
          [
            {
              bbox: { x: xPos, y: 0.3, width: 0.15, height: 0.35 },
              sharpness: 18 + f * 2,
              areaRatio: 0.05,
              signature: new Array(16).fill(140),
            },
          ],
          baseTime + f * 0.25,
        );
      }
      // Gap frames with empty conveyor before next product
      tracker10.step([], baseTime + 1.1);
      tracker10.step([], baseTime + 1.4);
    }
    tracker10.flushAll();
    expect(tracker10.getConfirmedTracks()).toHaveLength(10);

    // 100 unique products moving 2-per-frame across 50 conveyor waves (zero duplicate counting)
    const tracker100 = new MultiObjectTrackManager({ maxMissedFrames: 1, minFramesToConfirm: 2 });
    for (let wave = 0; wave < 50; wave += 1) {
      const tBase = wave * 2.0;
      for (let f = 0; f < 3; f += 1) {
        const xLeft = 0.1 + f * 0.12;
        tracker100.step(
          [
            {
              bbox: { x: xLeft, y: 0.12, width: 0.14, height: 0.24 },
              sharpness: 20,
              areaRatio: 0.03,
              signature: new Array(16).fill(120),
            },
            {
              bbox: { x: xLeft, y: 0.56, width: 0.14, height: 0.24 },
              sharpness: 22,
              areaRatio: 0.03,
              signature: new Array(16).fill(130),
            },
          ],
          tBase + f * 0.2,
        );
      }
      tracker100.step([], tBase + 0.8);
      tracker100.step([], tBase + 1.1);
    }
    tracker100.flushAll();
    expect(tracker100.getConfirmedTracks()).toHaveLength(100);
  });

  it('segments multiple distinct foreground regions per frame and handles empty 0-product frames safely', () => {
    const w = 160;
    const h = 96;
    const blankFrame = new Uint8ClampedArray(w * h * 4).fill(210);
    const blankResult = analyzeConveyorRgbaFrame(blankFrame, w, h, null);
    expect(blankResult.regions).toHaveLength(0);

    // Paint two separate dark bottles on bright conveyor background
    const activeFrame = new Uint8ClampedArray(w * h * 4).fill(210);
    const paintRect = (rx0: number, ry0: number, rx1: number, ry1: number) => {
      for (let y = ry0; y < ry1; y += 1) {
        for (let x = rx0; x < rx1; x += 1) {
          const i = (y * w + x) * 4;
          activeFrame[i] = 35;
          activeFrame[i + 1] = 28;
          activeFrame[i + 2] = 20;
          activeFrame[i + 3] = 255;
        }
      }
    };
    paintRect(20, 20, 44, 72);
    paintRect(108, 20, 134, 72);

    const detected = analyzeConveyorRgbaFrame(activeFrame, w, h, blankResult.nextBgGray);
    expect(detected.regions.length).toBeGreaterThanOrEqual(2);

    const evalRes = evaluateCropPixels({
      rgba: new Uint8ClampedArray(32 * 32 * 4).fill(180),
      width: 32,
      height: 32,
      rules: DEFAULT_QUALITY_RULES,
      productCode: 'SKU-409',
      productSeedIndex: 1,
    });
    expect(evalRes.decision).toBe('PASS');
    expect(evalRes.categoryChecks).toHaveLength(5);
  });

  it('supports cumulative multiple video sessions (100 + 250 = 350) and updates Overview, Analytics, and PDF when deleting sessions/products', async () => {
    const userId = 'operator-video-test';
    saveWorkspaceData(userId, false, createEmptyWorkspace());

    const sess1Id = 'vsess-batch-1';
    upsertVideoInspectionSession(userId, false, {
      session_id: sess1Id,
      video_name: 'conveyor-run-1.mp4',
      file_size_bytes: 1_200_000,
      duration_sec: 30,
      width: 1280,
      height: 720,
      sampling_fps: 4,
      total_detected: 100,
      pass_count: 85,
      fail_count: 15,
      review_count: 0,
      status: 'completed',
      created_at: '2026-12-19T01:00:00Z',
      completed_at: '2026-12-19T01:01:00Z',
    });

    for (let i = 0; i < 100; i += 1) {
      const isFail = i < 15;
      appendWorkspaceInspection(
        userId,
        false,
        makeFakeUnit({
          id: `s1-${i}`,
          sessionId: sess1Id,
          decision: isFail ? 'FAIL' : 'PASS',
          score: isFail ? 55 : 98,
          defectType: isFail ? 'surface scratch' : undefined,
        }),
      );
    }

    const sess2Id = 'vsess-batch-2';
    upsertVideoInspectionSession(userId, false, {
      session_id: sess2Id,
      video_name: 'conveyor-run-2.mp4',
      file_size_bytes: 2_800_000,
      duration_sec: 75,
      width: 1280,
      height: 720,
      sampling_fps: 4,
      total_detected: 250,
      pass_count: 210,
      fail_count: 40,
      review_count: 0,
      status: 'completed',
      created_at: '2026-12-19T02:00:00Z',
      completed_at: '2026-12-19T02:02:00Z',
    });

    for (let i = 0; i < 250; i += 1) {
      const isFail = i < 40;
      appendWorkspaceInspection(
        userId,
        false,
        makeFakeUnit({
          id: `s2-${i}`,
          sessionId: sess2Id,
          decision: isFail ? 'FAIL' : 'PASS',
          score: isFail ? 58 : 97,
          defectType: isFail ? 'hairline crack' : undefined,
        }),
      );
    }

    const wsAfterTwo = loadWorkspaceData(userId, false);
    const overviewAfterTwo = computeWorkspaceOverview(wsAfterTwo.inspections);
    expect(overviewAfterTwo.total_inspections).toBe(350);
    expect(overviewAfterTwo.pass_count).toBe(295);
    expect(overviewAfterTwo.fail_count).toBe(55);

    // Delete 1 defective product -> totals drop cleanly from 350 -> 349, fail 55 -> 54
    const afterUnitDelete = deleteWorkspaceInspection(userId, false, 's1-0');
    const overviewAfterUnit = computeWorkspaceOverview(afterUnitDelete.workspace.inspections);
    expect(overviewAfterUnit.total_inspections).toBe(349);
    expect(overviewAfterUnit.fail_count).toBe(54);

    // Delete session 1 -> only session 2's 250 records remain
    const afterSessDelete = deleteWorkspaceVideoSession(userId, false, sess1Id);
    const overviewAfterSess = computeWorkspaceOverview(afterSessDelete.workspace.inspections);
    expect(overviewAfterSess.total_inspections).toBe(250);
    expect(overviewAfterSess.pass_count).toBe(210);
    expect(overviewAfterSess.fail_count).toBe(40);

    const analyticsAfterDelete = computeRealQualityAnalytics({
      inspections: afterSessDelete.workspace.inspections,
      products: [],
      batches: [],
      granularity: 'daily',
    });
    expect(analyticsAfterDelete.totalInspections).toBe(250);
    expect(analyticsAfterDelete.rejectedUnitsCount).toBe(40);

    const totalsCheck = computeReconciledTotals(afterSessDelete.workspace.inspections);
    expect(totalsCheck.totalInspections).toBe(250);

    const pdfBlob = await buildInspectraReportPdfBlob({
      reportId: 'RPT-VIDEO-250',
      reportTitle: 'Video Session Summary',
      dateRangeLabel: '2026-12-19',
      generatedAt: '2026-12-19 02:15',
      isDemo: false,
      inspections: afterSessDelete.workspace.inspections.slice(0, 12),
    });
    expect(pdfBlob.type).toBe('application/pdf');
    expect(pdfBlob.size).toBeGreaterThan(500);
  });

  it('validates supported video MIME/extensions inside VideoDropzone and rejects corrupted/unsupported files', async () => {
    const onSelect = vi.fn();
    render(<VideoDropzone onSelectVideo={onSelect} showDemoSample={false} />);

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['bad'], 'notes.pdf', { type: 'application/pdf' })] },
    });
    expect(
      await screen.findByText(/Unsupported file format "notes.pdf"/i),
    ).toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();

    const validMp4 = new File(['mock-video-bytes'], 'line-run.mp4', { type: 'video/mp4' });
    fireEvent.change(input, { target: { files: [validMp4] } });
    expect(onSelect).toHaveBeenCalledWith(validMp4);
  });

  it('renders looping muted playsInline conveyor background videos on both HomePage and transparent LoginPage', () => {
    const { container: homeContainer } = renderWithRouter(<HomePage />, '/');
    const homeVideos = homeContainer.querySelectorAll('video');
    expect(homeVideos.length).toBeGreaterThanOrEqual(1);
    homeVideos.forEach((v) => {
      expect(v.autoplay).toBe(true);
      expect(v.loop).toBe(true);
      expect(v.muted).toBe(true);
      expect(v.playsInline).toBe(true);
      expect(v.getAttribute('poster')).toBeTruthy();
    });

    const { container: loginContainer } = renderWithRouter(<LoginPage />, '/login');
    const loginVideos = loginContainer.querySelectorAll('video');
    expect(loginVideos.length).toBe(1);
    const loginVid = loginVideos[0];
    expect(loginVid.autoplay).toBe(true);
    expect(loginVid.loop).toBe(true);
    expect(loginVid.muted).toBe(true);
    expect(loginVid.playsInline).toBe(true);
    expect(loginVid.getAttribute('poster')).toBeTruthy();
    expect(loginVid.className).toContain('object-cover');
  });
});
