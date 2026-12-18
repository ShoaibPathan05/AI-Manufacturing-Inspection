import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppErrorBoundary } from '@/app/AppErrorBoundary';
import { AppProviders } from '@/app/providers';
import { ProductsPage } from '@/features/products/ProductsPage';
import { QualityControlPage } from '@/features/quality/QualityControlPage';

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

  it('generates and requests PDF reports across consolidated Quality Control & History', async () => {
    const windowOpenSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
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

    renderRoute(<QualityControlPage />, '/quality-control?tab=reports', '/quality-control');
    expect(await screen.findByText('Report Scope & Filters')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /1\. Individual Product Report/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /2\. One-Day Report/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /3\. Custom Single-Day Report/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /4\. Current Month Report/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /5\. Custom Date-Range Report/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Download PDF Report/i }));
    await vi.waitFor(() => {
      expect(windowOpenSpy).toHaveBeenCalledWith(
        'https://example.test/reports/rep-001.pdf',
        '_blank',
        'noopener,noreferrer',
      );
    });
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
