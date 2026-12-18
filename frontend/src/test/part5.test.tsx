import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppErrorBoundary } from '@/app/AppErrorBoundary';
import { AppProviders } from '@/app/providers';
import { ProductsPage } from '@/features/products/ProductsPage';
import { ProductReportPage } from '@/features/reports/ProductReportPage';
import { CameraSettingsPage } from '@/features/settings/CameraSettingsPage';

function renderRoute(element: React.ReactElement, path = '/', pattern = '/') {
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AppProviders>
        <Routes>
          <Route path={pattern} element={element} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  );
}

describe('Part 5 — Final Polish, Accessibility, Reports & Recovery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('closes ProductFormModal on Escape key press', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    renderRoute(<ProductsPage />, '/products', '/products');

    fireEvent.click(await screen.findByRole('button', { name: /Add Product/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders CameraSettingsPage and handles unavailable mediaDevices cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    renderRoute(<CameraSettingsPage />, '/settings/cameras', '/settings/cameras');

    expect(
      await screen.findByText('Station Cameras & Production Lines'),
    ).toBeInTheDocument();
    expect(screen.getByText('Industrial IP / RTSP Camera Fleet')).toBeInTheDocument();
  });

  it('requests filtered PDF report and shows download link only when backend supplies URL', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : '';
      if (url.endsWith('/api/v1/reports') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            data: {
              report_id: 'rep-001',
              status: 'processing',
              download_url: null,
              created_at: '2026-12-18T10:00:00Z',
              completed_at: null,
            },
          }),
          { status: 202, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/reports/rep-001')) {
        return new Response(
          JSON.stringify({
            data: {
              report_id: 'rep-001',
              status: 'completed',
              download_url: 'https://example.test/reports/rep-001.pdf',
              created_at: '2026-12-18T10:00:00Z',
              completed_at: '2026-12-18T10:00:02Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    renderRoute(<ProductReportPage />, '/reports', '/reports');
    fireEvent.click(await screen.findByRole('button', { name: /Request PDF Report/i }));

    const downloadLink = await screen.findByRole('link', { name: /Download Ready PDF/i });
    expect(downloadLink).toHaveAttribute('href', 'https://example.test/reports/rep-001.pdf');
  });

  it('catches unexpected component errors with AppErrorBoundary recovery UI', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = () => {
      throw new Error('Simulated crash');
    };

    render(
      <AppErrorBoundary>
        <Broken />
      </AppErrorBoundary>,
    );

    expect(screen.getByText('Workstation View Interrupted')).toBeInTheDocument();
    expect(screen.getByText('Simulated crash')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reload/i })).toBeInTheDocument();
    spy.mockRestore();
  });
});
