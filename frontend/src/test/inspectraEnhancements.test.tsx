import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { CameraCapture, MultiImageDropzone } from '@/components/inspection';
import { Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { AnalyticsPage } from '@/features/analytics/AnalyticsPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ContinuousScanPage } from '@/features/inspection/ContinuousScanPage';
import { ProductsPage } from '@/features/products/ProductsPage';
import { QualityControlPage } from '@/features/quality/QualityControlPage';
import { computeRealQualityAnalytics } from '@/lib/analytics/analyticsEngine';
import {
  computeReconciledTotals,
  filterInspectionsForReport,
} from '@/lib/analytics/inspectionMetrics';
import { buildInspectraReportPdfBlob } from '@/lib/reports/pdfReportBuilder';
import { signatureDistance } from '@/lib/inspection/liveCameraTracker';
import { SYNTHETIC_INSPECTIONS, SYNTHETIC_PRODUCTS } from '@/lib/demo/syntheticData';
import {
  applyQualityRulesFilterAndScore,
  runMultiImageInspectionPipeline,
} from '@/lib/inspection/multiImagePipeline';
import { DEFAULT_QUALITY_RULES, loadWorkspaceData } from '@/lib/workspace/workspaceStore';

function renderAt(element: React.ReactElement, initialEntry = '/') {
  return render(
    <MemoryRouter
      initialEntries={[initialEntry]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AppProviders>{element}</AppProviders>
    </MemoryRouter>,
  );
}

describe('INSPECTRA Enhancements — Auth, Isolation, Sidebar, Multi-Image & Webcam', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('offers Login, Sign Up, and Explore Demo on LoginPage and creates clean isolated workspaces', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    render(
      <MemoryRouter
        initialEntries={['/login']}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppProviders>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/demo/dashboard" element={<DashboardPage />} />
          </Routes>
        </AppProviders>
      </MemoryRouter>,
    );

    // Three options visible
    expect(screen.getByRole('tab', { name: 'Login' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Sign Up' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Explore Demo/i })).toBeInTheDocument();

    // Sign Up creates a clean empty workspace (0 inspections, never inherits demo data)
    fireEvent.click(screen.getByRole('tab', { name: 'Sign Up' }));
    fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Priya Nair' } });
    fireEvent.change(screen.getByLabelText('Plant / Organization'), {
      target: { value: 'Titan Castings' },
    });
    fireEvent.change(screen.getByLabelText('Work Email'), {
      target: { value: 'priya@titancastings.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'securepass123' } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), {
      target: { value: 'securepass123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Clean Workspace/i }));

    await waitFor(
      () => {
        expect(screen.getByText('Production Quality Overview')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // Must NOT show synthetic demo count (14,820) or unwanted labels
    expect(screen.queryByText('14,820')).not.toBeInTheDocument();
    expect(screen.queryByText('10ml Amber Vial · SKU-409')).not.toBeInTheDocument();
    expect(screen.queryByText('Backend Offline')).not.toBeInTheDocument();
    expect(
      await screen.findByText('No inspections recorded yet', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it('opens isolated Demo Mode with DEMO MODE indicator when clicking Explore Demo', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    render(
      <MemoryRouter
        initialEntries={['/login']}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppProviders>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/demo/dashboard" element={<DashboardPage />} />
          </Routes>
        </AppProviders>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Explore Demo/i }));

    await waitFor(
      () => {
        expect(screen.getByText('Production Quality Overview')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );
    expect(screen.getAllByText('DEMO MODE').length).toBeGreaterThanOrEqual(1);
    expect(await screen.findByText('VL-2026-8841', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getAllByText(String(SYNTHETIC_INSPECTIONS.length)).length).toBeGreaterThanOrEqual(
      1,
    );
  });

  it('keeps Continuous Inspection as the only Inspection item and links Administration directly without submenu', () => {
    renderAt(
      <Sidebar
        collapsed={false}
        onToggleCollapse={() => {}}
        mobileOpen={false}
        onCloseMobile={() => {}}
      />,
      '/inspections/continuous',
    );

    expect(screen.getAllByLabelText('INSPECTRA').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('link', { name: 'Continuous Inspection' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Continuous Scan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Image Upload' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Webcam Capture' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Inspection Results' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Production Management' }));
    expect(screen.queryByRole('link', { name: 'Batches' })).not.toBeInTheDocument();

    // Camera Configuration and Root Cause Analysis removed from sidebar
    fireEvent.click(screen.getByRole('button', { name: 'Quality Intelligence' }));
    expect(screen.queryByRole('link', { name: /Root Cause Analysis/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Defect Trends & Predictive/i })).toBeInTheDocument();

    const adminLink = screen.getByRole('link', { name: 'Administration' });
    expect(adminLink).toHaveAttribute('href', '/settings/quality-rules');
    expect(screen.queryByRole('link', { name: /Camera Configuration/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Product Reports/i })).not.toBeInTheDocument();
  });

  it('removes 10ml Amber Vial · SKU-409 and Backend Offline from Topbar and displays video-based Continuous Inspection', () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderAt(<Topbar title="Inspection Overview" onOpenMobileMenu={() => {}} />, '/dashboard');
    expect(screen.queryByText('10ml Amber Vial · SKU-409')).not.toBeInTheDocument();
    expect(screen.queryByText('Backend Offline')).not.toBeInTheDocument();

    renderAt(<ContinuousScanPage />, '/inspections/continuous');
    expect(
      screen.queryByText(/Synthetic Demo Preview Active \(Backend Offline\)/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/Video Processing & Product Extraction/i)).toBeInTheDocument();
    expect(screen.getByText(/Recently Inspected Products/i)).toBeInTheDocument();
    expect(screen.getByText(/Video Inspection Session History/i)).toBeInTheDocument();
  });

  it('supports multiple image selection, adding more, individual removal, and clearing in MultiImageDropzone', () => {
    let staged: File[] = [];
    const onFilesChange = (next: File[]) => {
      staged = next;
    };

    const { rerender } = render(
      <MultiImageDropzone files={staged} onFilesChange={onFilesChange} />,
    );

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.multiple).toBe(true);

    const file1 = new File(['a'], 'part-front.jpg', { type: 'image/jpeg' });
    const file2 = new File(['b'], 'part-side.png', { type: 'image/png' });
    const badFile = new File(['c'], 'notes.txt', { type: 'text/plain' });

    fireEvent.change(input, { target: { files: [file1, file2, badFile] } });
    rerender(<MultiImageDropzone files={staged} onFilesChange={onFilesChange} />);

    expect(screen.getByText('2 Images Selected')).toBeInTheDocument();
    expect(screen.getByText('part-front.jpg')).toBeInTheDocument();
    expect(screen.getByText('part-side.png')).toBeInTheDocument();
    expect(screen.getByText(/Unsupported format/i)).toBeInTheDocument();

    // Remove individual image
    fireEvent.click(screen.getByRole('button', { name: 'Remove part-front.jpg' }));
    rerender(<MultiImageDropzone files={staged} onFilesChange={onFilesChange} />);
    expect(screen.getByText('1 Image Selected')).toBeInTheDocument();

    // Clear all
    fireEvent.click(screen.getByRole('button', { name: /Clear All/i }));
    rerender(<MultiImageDropzone files={staged} onFilesChange={onFilesChange} />);
    expect(screen.queryByText('1 Image Selected')).not.toBeInTheDocument();
  });

  it('processes every uploaded image in multi-image pipeline and deduplicates cross-view demo defects without inventing IDs', async () => {
    // Mock Image & FileReader in jsdom for deterministic image dimension decoding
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

    const files = [
      new File(['img1'], 'flange-view-1.jpg', { type: 'image/jpeg' }),
      new File(['img2'], 'flange-view-2.jpg', { type: 'image/jpeg' }),
    ];

    const demoResult = await runMultiImageInspectionPipeline({
      files,
      source: 'upload',
      groupingMode: 'single_product',
      isDemoSession: true,
    });

    expect(demoResult.totalImages).toBe(2);
    expect(demoResult.inspections).toHaveLength(1);
    expect(demoResult.inspections[0].images).toHaveLength(2);
    // Undetected IDs remain null / unavailable (never invented)
    expect(demoResult.inspections[0].product_code).toBeNull();
    expect(demoResult.inspections[0].batch_code).toBeNull();

    // Stored in demo sandbox, not in any user workspace
    const demoWs = loadWorkspaceData(undefined, true);
    expect(demoWs.inspections.some((i) => i.inspection_id === demoResult.inspections[0].inspection_id)).toBe(true);
    const userWs = loadWorkspaceData('real-user-123', false);
    expect(userWs.inspections).toHaveLength(0);
  });

  it('handles webcam permission denied error cleanly without showing fake camera feed', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([]),
        getUserMedia: vi.fn().mockRejectedValue(
          Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
        ),
      },
    });

    renderAt(<CameraCapture onInspectCaptures={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /Start Camera/i }));

    expect((await screen.findAllByText('Camera Error')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Camera permission was denied/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry Camera/i })).toBeInTheDocument();
  });

  it('attaches live MediaStream to HTMLVideoElement srcObject and keeps stream alive across parent stage updates', async () => {
    const fakeTrack = { stop: vi.fn(), onended: null, getSettings: () => ({ deviceId: 'cam-1' }) };
    const fakeStream = { getTracks: () => [fakeTrack], getVideoTracks: () => [fakeTrack] };

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([
          { kind: 'videoinput', deviceId: 'cam-1', label: 'Integrated USB Camera' },
        ]),
        getUserMedia: vi.fn().mockResolvedValue(fakeStream),
      },
    });

    const stageChanges: string[] = [];
    renderAt(
      <CameraCapture
        onInspectCaptures={vi.fn()}
        onStageChange={(stage) => stageChanges.push(stage)}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Start Camera/i }));

    expect(await screen.findByRole('button', { name: /Restart Camera/i })).toBeInTheDocument();
    const videoEl = document.querySelector('video') as HTMLVideoElement;
    expect(videoEl).toBeTruthy();
    expect(videoEl.srcObject).toBe(fakeStream);
    expect(stageChanges).toContain('waiting_for_product');
    expect(fakeTrack.stop).not.toHaveBeenCalled();
    expect(screen.getAllByText('Waiting for Product').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Detecting Product')).toBeInTheDocument();
  });

  it('supports soft archival via Delete Product while preserving associated historical inspection records', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderAt(<ProductsPage />, '/demo/products');

    expect((await screen.findAllByText('10ml Amber Borosilicate Vial')).length).toBeGreaterThanOrEqual(
      1,
    );
    const deleteButtons = screen.getAllByRole('button', {
      name: /Delete 10ml Amber Borosilicate Vial/i,
    });
    fireEvent.click(deleteButtons[0]);

    expect(await screen.findByText(/Archive \/ Delete Product Profile\?/i)).toBeInTheDocument();
    expect(screen.getByText(/records preserved/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm Archive/i }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Delete 10ml Amber Borosilicate Vial/i })).not.toBeInTheDocument();
    });
    expect(screen.getByText('VL-2026-8841')).toBeInTheDocument();
  });

  it('applies quality rules thresholds and confidence gates to defect scoring', () => {
    const scoredStrict = applyQualityRulesFilterAndScore(SYNTHETIC_INSPECTIONS[0].defects, {
      ...DEFAULT_QUALITY_RULES,
      detection_confidence_threshold: 95,
    });
    expect(scoredStrict.filteredDefects).toHaveLength(0);
    expect(scoredStrict.decision).toBe('PASS');

    const scoredNormal = applyQualityRulesFilterAndScore(
      SYNTHETIC_INSPECTIONS[0].defects,
      DEFAULT_QUALITY_RULES,
    );
    expect(scoredNormal.filteredDefects.length).toBeGreaterThan(0);
    expect(scoredNormal.decision).toBe('FAIL');
  });

  it('centralizes all inspections, human review, multi-angle coverage, and PDF report exports in QualityControlPage', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderAt(<QualityControlPage />, '/demo/quality-control');
    expect(
      await screen.findByText('Quality Control, Inspection History & Reporting Centre'),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Individual Defect Details/i, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getAllByText('Selected Unit Inspection').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: 'Cracks' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unknown Anomalies' })).toBeInTheDocument();
    expect(screen.getAllByText(/physical mm² unavailable/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /Download Product Report/i })).toBeInTheDocument();

    // Verify reconciliation math and report date range filtering + real PDF Blob output
    const totals = computeReconciledTotals(SYNTHETIC_INSPECTIONS);
    expect(totals.totalInspections).toBe(SYNTHETIC_INSPECTIONS.length);
    const filteredMonth = filterInspectionsForReport(
      SYNTHETIC_INSPECTIONS,
      SYNTHETIC_PRODUCTS,
      {
        mode: 'custom_range',
        dateFrom: '2026-12-01',
        dateTo: '2026-12-31',
      },
    );
    expect(filteredMonth.length).toBe(SYNTHETIC_INSPECTIONS.length);
    const pdfBlob = await buildInspectraReportPdfBlob({
      reportId: 'RPT-TEST',
      reportTitle: 'Test Report',
      dateRangeLabel: '2026-12-01 to 2026-12-31',
      generatedAt: '2026-12-18',
      isDemo: true,
      inspections: filteredMonth,
    });
    const unitPdfBlob = await buildInspectraReportPdfBlob({
      reportId: 'RPT-UNIT-1',
      reportTitle: 'Individual Product Inspection Report',
      dateRangeLabel: '2026-12-18',
      generatedAt: '2026-12-18',
      isDemo: true,
      inspections: [SYNTHETIC_INSPECTIONS[0]],
    });
    expect(unitPdfBlob.type).toBe('application/pdf');
    expect(unitPdfBlob.size).toBeGreaterThan(200);
    expect(pdfBlob.type).toBe('application/pdf');
    expect(pdfBlob.size).toBeGreaterThan(200);
  });

  it('computes AnalyticsPage strictly from actual inspection records and shows empty/insufficient prediction states', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    // Live camera tracker signature comparison prevents duplicate tracking of identical frames
    const sigA = new Array(64).fill(100);
    const sigSame = new Array(64).fill(101);
    const sigNew = new Array(64).fill(180);
    expect(signatureDistance(sigA, sigSame)).toBeLessThan(2);
    expect(signatureDistance(sigA, sigNew)).toBeGreaterThan(20);

    // Real analytics engine returns insufficient prediction when < 5 records
    const emptyAnalytics = computeRealQualityAnalytics({
      inspections: [],
      products: [],
      batches: [],
      granularity: 'daily',
    });
    expect(emptyAnalytics.prediction.sufficient).toBe(false);
    expect(emptyAnalytics.prediction.message).toMatch(/Not enough historical data/i);

    renderAt(<AnalyticsPage />, '/demo/analytics');
    expect(
      (await screen.findAllByText('Defect Trends & Predictive Quality')).length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      await screen.findByText('Severity Distribution (Detected Defects)'),
    ).toBeInTheDocument();
    expect(screen.getByText('Inspection Activity Trend')).toBeInTheDocument();
    expect(screen.getByText('Defect Distribution')).toBeInTheDocument();
    expect(screen.getByText('Batch Comparisons')).toBeInTheDocument();
    expect(screen.getByText('Statistical Trend Ready')).toBeInTheDocument();
  });
});
