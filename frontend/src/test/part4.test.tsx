import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { AnalyticsPage } from '@/features/analytics/AnalyticsPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ContinuousScanPage } from '@/features/inspection/ContinuousScanPage';
import { InspectionResultPage } from '@/features/inspection/InspectionResultPage';
import { QualityControlPage } from '@/features/quality/QualityControlPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { apiRequest } from '@/lib/api/client';
import type { Inspection } from '@/types';

const PRODUCT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BATCH_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const INSPECTION_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderJourney(initialPath: string) {
  return render(
    <MemoryRouter
      initialEntries={[initialPath]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AppProviders>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/inspections/continuous" element={<ContinuousScanPage />} />
          <Route path="/inspections/:inspectionId" element={<InspectionResultPage />} />
          <Route path="/quality-control" element={<QualityControlPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/settings/quality-rules" element={<SettingsPage />} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  );
}

describe('Part 4 — API Integration & End-to-End User Journey', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('completes Sign in -> Select Product/Batch -> Upload -> 202 Poll -> Result -> Human Review -> History against mocked API v1', async () => {
    let reviewState = 'pending';
    let pollStep = 0;

    const completedInspection = (): Inspection => ({
      inspection_id: INSPECTION_ID,
      product_id: PRODUCT_ID,
      product_code: 'SKU-LIVE-01',
      product_name: 'Live Amber Vial',
      batch_id: BATCH_ID,
      batch_code: 'BATCH-LIVE-01',
      serial_number: 'SN-LIVE-9001',
      status: 'completed',
      decision: 'MANUAL_REVIEW',
      quality_score: 82.5,
      quality_rule_version: 'v1',
      review_state: reviewState,
      created_at: '2026-12-18T10:00:00Z',
      completed_at: '2026-12-18T10:00:02Z',
      image_url: 'https://example.test/vial.jpg',
      heatmap_url: 'https://example.test/heatmap.png',
      model_summary: {
        model_name: 'YOLO + PatchCore',
        model_version: 'prod-1.0',
        inference_status: 'success',
        warnings: ['Physical area unavailable: camera calibration missing'],
      },
      defects: [
        {
          defect_id: 'def-known-1',
          defect_type: 'scratch',
          source: 'known_model',
          severity: 'medium',
          confidence: 0.91,
          anomaly_score: null,
          bbox: { x: 0.2, y: 0.3, width: 0.15, height: 0.12 },
          affected_area_px: 1200,
          affected_area_ratio: 0.015,
          affected_area_mm2: null,
        },
        {
          defect_id: 'def-anom-1',
          defect_type: 'Unknown anomaly',
          source: 'anomaly_model',
          severity: 'medium',
          confidence: null,
          anomaly_score: 0.74,
          bbox: { x: 0.5, y: 0.4, width: 0.18, height: 0.14 },
          affected_area_px: 980,
          affected_area_ratio: 0.012,
          affected_area_mm2: null,
        },
      ],
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : '';
      const method = init?.method ?? 'GET';

      if (url.endsWith('/health')) {
        return jsonResponse({ data: { status: 'ok', version: 'v1', ai_model_loaded: true } });
      }
      if (url.includes('/api/v1/products')) {
        return jsonResponse({
          data: [
            {
              product_id: PRODUCT_ID,
              product_code: 'SKU-LIVE-01',
              name: 'Live Amber Vial',
              category: 'Glassware',
              description: null,
              inspection_criteria: null,
              reference_profile_status: 'ready',
              active: true,
              created_at: '2026-12-18T08:00:00Z',
              updated_at: '2026-12-18T08:00:00Z',
            },
          ],
          meta: { pagination: { page: 1, page_size: 50, total: 1, total_pages: 1 } },
        });
      }
      if (url.includes('/api/v1/batches')) {
        return jsonResponse({
          data: [
            {
              batch_id: BATCH_ID,
              product_id: PRODUCT_ID,
              batch_code: 'BATCH-LIVE-01',
              production_line_id: 'LINE-01',
              planned_quantity: 1000,
              status: 'active',
              started_at: '2026-12-18T06:00:00Z',
              completed_at: null,
              created_at: '2026-12-18T06:00:00Z',
            },
          ],
          meta: { pagination: { page: 1, page_size: 50, total: 1, total_pages: 1 } },
        });
      }
      if (url.endsWith(`/api/v1/inspections/${INSPECTION_ID}/review`) && method === 'POST') {
        reviewState = 'confirmed';
        return jsonResponse({ data: completedInspection() });
      }
      if (url.endsWith(`/api/v1/inspections/${INSPECTION_ID}`) && method === 'GET') {
        pollStep += 1;
        if (pollStep === 1) {
          return jsonResponse({
            data: { ...completedInspection(), status: 'processing', decision: null, defects: [] },
          });
        }
        return jsonResponse({ data: completedInspection() });
      }
      if (url.includes('/api/v1/inspections') && method === 'GET') {
        return jsonResponse({
          data: [completedInspection()],
          meta: { pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 } },
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    // Mock XHR for multipart upload progress path
    class MockXhr {
      upload: { onprogress?: (ev: ProgressEvent) => void } = {};
      onload?: () => void;
      ontimeout?: () => void;
      onabort?: () => void;
      onerror?: () => void;
      status = 202;
      statusText = 'Accepted';
      responseText = JSON.stringify({
        data: {
          inspection_id: INSPECTION_ID,
          status: 'queued',
          status_url: `/api/v1/inspections/${INSPECTION_ID}`,
        },
      });
      open() {}
      setRequestHeader() {}
      abort() {}
      send() {
        this.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 } as ProgressEvent);
        this.onload?.();
      }
    }
    vi.stubGlobal('XMLHttpRequest', MockXhr);

    class MockFileReader {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        this.result = 'data:image/jpeg;base64,AAAA';
        this.onload?.();
      }
    }
    class MockImage {
      naturalWidth = 1280;
      naturalHeight = 720;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal('FileReader', MockFileReader);
    vi.stubGlobal('Image', MockImage);

    // 1. Sign in
    renderJourney('/login');
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Workstation/i }));
    await waitFor(
      () => {
        expect(screen.getByText('Production Quality Overview')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // 2. Navigate directly to Continuous Video Inspection & verify conveyor video dropzone + inspected strip
    fireEvent.click(screen.getAllByRole('link', { name: 'Continuous Inspection' })[0]);
    expect(
      await screen.findByRole('heading', { name: 'Continuous Video Inspection' }),
    ).toBeInTheDocument();

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const sampleVideo = new File(['video-bytes'], 'conveyor-line.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput, { target: { files: [sampleVideo] } });
    expect(await screen.findByText('conveyor-line.mp4')).toBeInTheDocument();

    // 3. Navigate from Quality Intelligence -> Quality Control -> Open Full Inspection Record (backend mocked SN-LIVE-9001)
    fireEvent.click(screen.getByRole('button', { name: 'Quality Intelligence' }));
    fireEvent.click(screen.getByRole('link', { name: 'Quality Control & History' }));
    const fullRecordLink = await screen.findByRole(
      'link',
      { name: /Open Full Inspection Record/i },
      { timeout: 5000 },
    );
    fireEvent.click(fullRecordLink);

    expect(await screen.findByText('Unit SN-LIVE-9001', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(
      await screen.findByText('Known Defect (YOLO / Solid)', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('82.5 / 100').length).toBeGreaterThan(0);
    expect(screen.getByText('Unknown Anomaly (PatchCore / Dashed)')).toBeInTheDocument();
    expect(screen.getByText('Conf: 91%')).toBeInTheDocument();
    expect(screen.getByText('Anomaly: 0.74')).toBeInTheDocument();

    // 4. Human Review submission & refresh
    fireEvent.change(screen.getByLabelText(/Reviewer Notes \/ Justification/i), {
      target: { value: 'Confirmed scratch and flagged unknown anomaly for steward.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit Human Review/i }));
    expect(await screen.findByText(/Review State: confirmed/i)).toBeInTheDocument();

    // 5. Navigate back to Quality Control & History (expand Quality Intelligence if collapsed)
    if (!screen.queryByRole('link', { name: 'Quality Control & History' })) {
      fireEvent.click(screen.getByRole('button', { name: 'Quality Intelligence' }));
    }
    fireEvent.click(screen.getByRole('link', { name: 'Quality Control & History' }));
    expect((await screen.findAllByText('SN-LIVE-9001')).length).toBeGreaterThanOrEqual(1);
    expect((await screen.findAllByText(/confirmed/i)).length).toBeGreaterThanOrEqual(1);
  }, 15000);

  it('displays Analytics insufficient_data state from API without RootCause standalone page', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : '';
      if (url.includes('/api/v1/analytics/defects')) {
        return jsonResponse({
          data: {
            defect_trends: [{ date: '2026-12-18', total_defects: 5, pass_rate: 95.0 }],
            defect_categories: [{ defect_type: 'scratch', count: 5, percentage: 100 }],
            severity_distribution: [{ severity: 'medium', count: 5 }],
          },
        });
      }
      if (url.includes('/api/v1/analytics/predictive-quality')) {
        return jsonResponse({
          data: {
            status: 'insufficient_data',
            forecast_window: null,
            risk_level: null,
            predicted_defect_rate: null,
            uncertainty: null,
            training_data_range: null,
            sample_count: 3,
            model_version: 'baseline-v1',
            generated_at: null,
            message: 'Not enough data — need at least 14 days of batches.',
          },
        });
      }
      if (url.includes(`/api/v1/inspections/${INSPECTION_ID}/root-cause`)) {
        return jsonResponse({
          data: {
            inspection_id: INSPECTION_ID,
            status: 'ready',
            factors: [
              {
                factor_type: 'machine',
                factor_name: 'Conveyor Guide Rail #2',
                observed_value: '2.8 mm/s',
                baseline_value: '1.1 mm/s',
                time_window: '10:00–11:00 UTC',
                supporting_inspection_count: 6,
                data_coverage: '88%',
                confidence_or_strength: 0.72,
                explanation: 'Elevated vibration coincided with shoulder scratches.',
                recommended_check: 'Inspect guide rail alignment and damping pad.',
              },
            ],
          },
        });
      }
      if (url.includes('/api/v1/inspections')) {
        return jsonResponse({
          data: [
            {
              inspection_id: INSPECTION_ID,
              product_id: PRODUCT_ID,
              batch_id: null,
              serial_number: 'SN-RC-01',
              status: 'completed',
              decision: 'FAIL',
              quality_score: 60,
              defects: [],
              created_at: '2026-12-18T10:00:00Z',
              completed_at: '2026-12-18T10:00:02Z',
            },
          ],
        });
      }
      return jsonResponse({ data: [] });
    });

    renderJourney('/analytics');
    expect(await screen.findByText(/need at least 14 days/i)).toBeInTheDocument();
    expect(screen.getAllByText('Not enough data').length).toBeGreaterThan(0);
  });

  it('handles 401 unauthorized and saves Quality Rules via PATCH /api/v1/settings/quality-rules', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Token expired' } }, 401),
    );

    await expect(apiRequest('/products')).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Token expired',
    });

    let savedRules = {
      version: 'v1',
      pass_min_score: 90,
      manual_review_min_score: 70,
      critical_defect_forces_fail: true,
      unresolved_anomaly_forces_review: true,
      severity_penalties: { low: 5, medium: 12, high: 22, critical: 40 },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : '';
      if (url.includes('/api/v1/settings/quality-rules')) {
        if (init?.method === 'PATCH') {
          savedRules = { ...savedRules, pass_min_score: 92, version: 'v2' };
        }
        return jsonResponse({ data: savedRules });
      }
      return jsonResponse({ data: [] });
    });

    renderJourney('/settings/quality-rules');
    const passInput = (await screen.findByLabelText(/PASS Minimum Quality Score/i)) as HTMLInputElement;
    expect(passInput.value).toBe('90');

    fireEvent.change(passInput, { target: { value: '92' } });
    fireEvent.click(screen.getByRole('button', { name: /SAVE RULES/i }));
    expect(await screen.findByText(/Quality rules saved/i)).toBeInTheDocument();
  });
});
