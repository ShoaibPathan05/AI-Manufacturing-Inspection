import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { PRIMARY_NAV_TABS } from '@/components/layout/navConfig';
import { DefectOverlay } from '@/components/inspection';
import { DecisionBadge, SeverityBadge } from '@/components/ui';
import { LoginPage } from '@/features/auth/LoginPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ContinuousScanPage } from '@/features/inspection/ContinuousScanPage';
import { ProductImagesPage } from '@/features/products/ProductImagesPage';
import { QualityControlPage } from '@/features/quality/QualityControlPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { ApiClientError, apiRequest, resolveApiOrigin } from '@/lib/api/client';
import { SYNTHETIC_INSPECTIONS } from '@/lib/demo/syntheticData';
import { formatConfidence, formatLocalTimestamp, formatMetric } from '@/lib/utils/format';

function renderWithProviders(ui: React.ReactElement, initialEntry = '/') {
  return render(
    <MemoryRouter
      initialEntries={[initialEntry]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AppProviders>{ui}</AppProviders>
    </MemoryRouter>,
  );
}

describe('Design System & Status Badges', () => {
  it('renders DecisionBadge with accessible text labels for all decisions', () => {
    render(
      <div>
        <DecisionBadge decision="PASS" />
        <DecisionBadge decision="FAIL" />
        <DecisionBadge decision="MANUAL_REVIEW" />
        <DecisionBadge decision={null} />
      </div>,
    );

    expect(screen.getByText('PASS')).toBeInTheDocument();
    expect(screen.getByText('FAIL')).toBeInTheDocument();
    expect(screen.getByText('MANUAL REVIEW')).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();
  });

  it('renders SeverityBadge for all severity levels', () => {
    render(
      <div>
        <SeverityBadge severity="low" />
        <SeverityBadge severity="medium" />
        <SeverityBadge severity="high" />
        <SeverityBadge severity="critical" />
      </div>,
    );

    expect(screen.getByText('Low')).toBeInTheDocument();
    expect(screen.getByText('Medium')).toBeInTheDocument();
    expect(screen.getByText('High')).toBeInTheDocument();
    expect(screen.getByText('Critical')).toBeInTheDocument();
  });
});

describe('Formatting Helpers', () => {
  it('returns "Not available" instead of 0 for missing metrics', () => {
    expect(formatMetric(null)).toBe('Not available');
    expect(formatMetric(undefined)).toBe('Not available');
    expect(formatMetric(0)).toBe('0');
    expect(formatMetric(92.45, { suffix: '%', decimals: 1 })).toBe('92.5%');
    expect(formatConfidence(null)).toBe('Not available');
    expect(formatConfidence(0.84)).toBe('84%');
    expect(formatLocalTimestamp(null)).toBe('Not available');
  });
});

describe('API v1 Client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves default API origin cleanly', () => {
    expect(resolveApiOrigin()).toMatch(/^https?:\/\//);
  });

  it('parses structured backend ApiError envelope with request_id', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid product_id' },
          request_id: 'req-123',
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(apiRequest('/products')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Invalid product_id',
      requestId: 'req-123',
    } satisfies Partial<ApiClientError>);
  });

  it('does not override Content-Type when sending FormData', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: { ok: true } }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const formData = new FormData();
    formData.append('product_id', '00000000-0000-0000-0000-000000000001');

    await apiRequest('/inspections', { method: 'POST', body: formData });

    const [, init] = fetchSpy.mock.calls[0];
    const headers = init?.headers as Headers;
    expect(headers.has('Content-Type')).toBe(false);
  });
});

describe('Core Screens & Interactions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders split-screen LoginPage with demo notice and password visibility toggle', () => {
    renderWithProviders(<LoginPage />);

    expect(screen.getByText('Sign in to inspection station')).toBeInTheDocument();

    const passwordInput = screen.getByLabelText('Password') as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput.type).toBe('text');
  });

  it('renders Global Sidebar navigation and DashboardPage with synthetic preview when offline', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline in unit test'));

    renderWithProviders(<DashboardPage />);

    expect(screen.getAllByLabelText('INSPECTRA').length).toBeGreaterThanOrEqual(1);
    expect(PRIMARY_NAV_TABS).toHaveLength(5);
    expect(screen.getByRole('link', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Continuous Inspection' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: 'Production Management' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quality Intelligence' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Administration' })).toHaveAttribute(
      'href',
      '/settings/quality-rules',
    );

    // Expanding Production Management reveals Products & Product Images
    fireEvent.click(screen.getByRole('button', { name: 'Production Management' }));
    expect(screen.getByRole('link', { name: 'Products' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Product Images' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Batches' })).not.toBeInTheDocument();

    // Administration opens directly without any submenu button or Product Reports
    expect(screen.queryByRole('link', { name: 'Product Reports' })).not.toBeInTheDocument();

    await waitFor(
      () => {
        expect(screen.getByText('Production Quality Overview')).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
  });

  it('renders ContinuousScanPage with light theme, conveyor video upload, and Recently Inspected Products Strip', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderWithProviders(<ContinuousScanPage />);

    expect(
      screen.getByRole('heading', { name: 'Continuous Video Inspection' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Continuous Inspection Status/i)).toBeInTheDocument();
    expect(screen.getByText(/Drop conveyor belt video here/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Select Conveyor Video/i })).toBeInTheDocument();
    expect(screen.getByText(/Recently Inspected Products/i)).toBeInTheDocument();
  });

  it('renders ProductImagesPage with multi-angle reference staging and target checklist', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderWithProviders(<ProductImagesPage />);

    expect(await screen.findByText(/Upload Multi-Angle Reference Photos/i, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText(/Active Reference Angles/i)).toBeInTheDocument();
    expect(screen.getByText('Surface Scratches (≥ 0.3mm)')).toBeInTheDocument();
  });

  it('renders QualityControlPage consolidated inspection ledger & reports', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderWithProviders(<QualityControlPage />, '/demo/quality-control');

    const secondUnitRow = (await screen.findAllByText('VL-2026-8842'))[0];
    fireEvent.click(secondUnitRow);

    await waitFor(() => {
      expect(screen.getAllByText('76 / 100').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('toggles bounding box annotations in DefectOverlay', () => {
    const sample = SYNTHETIC_INSPECTIONS[0];
    render(
      <DefectOverlay
        imageUrl={sample.image_url}
        alt="Test unit"
        defects={sample.defects}
      />,
    );

    expect(screen.getByText('1. hairline crack')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Original Image/i }));
    expect(screen.queryByText('1. hairline crack')).not.toBeInTheDocument();
  });

  it('renders SettingsPage with only the 5 essential sections plus SAVE RULES and RESET TO DEFAULT', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderWithProviders(<SettingsPage />);

    expect(await screen.findByRole('button', { name: /SAVE RULES/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /RESET TO DEFAULT/i })).toBeInTheDocument();
    expect(screen.getByText('1. Product Configuration')).toBeInTheDocument();
    expect(screen.getByText('2. Defect Rules')).toBeInTheDocument();
    expect(screen.getByText('3. Quality Thresholds')).toBeInTheDocument();
    expect(screen.getByText('4. AI Detection Settings')).toBeInTheDocument();
    expect(screen.getByText('5. Inspection Decision Rules')).toBeInTheDocument();
  });
});
