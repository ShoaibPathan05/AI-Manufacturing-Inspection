import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { BatchDetailPage } from '@/features/batches/BatchDetailPage';
import { BatchesPage } from '@/features/batches/BatchesPage';
import { ContinuousScanPage } from '@/features/inspection/ContinuousScanPage';
import { InspectionResultPage } from '@/features/inspection/InspectionResultPage';
import { ProductDetailPage } from '@/features/products/ProductDetailPage';
import { ProductsPage } from '@/features/products/ProductsPage';
import { SYNTHETIC_BATCHES, SYNTHETIC_INSPECTIONS, SYNTHETIC_PRODUCTS } from '@/lib/demo/syntheticData';

function renderRoute(element: React.ReactElement, path = '/', routePattern = '/') {
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AppProviders>
        <Routes>
          <Route path={routePattern} element={element} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  );
}

describe('Part 3 — Products, Batches, Inspection Workflow, Result & Human Review', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders ProductsPage with search, category filter, card/table toggle, and Add Product modal', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderRoute(<ProductsPage />, '/products', '/products');

    expect(await screen.findByText('10ml Amber Borosilicate Vial')).toBeInTheDocument();
    expect(screen.getByText('SKU-409 · 11111111')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Card view' }));
    expect(screen.getByText('20ml Clear Sterile Vial')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Add Product/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Add Product Profile')).toBeInTheDocument();
  });

  it('renders ProductDetailPage with reference images, batches, and inspections', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const product = SYNTHETIC_PRODUCTS[0];

    renderRoute(
      <ProductDetailPage />,
      `/products/${product.product_id}`,
      '/products/:productId',
    );

    expect(await screen.findByText(`${product.name} (${product.product_code})`)).toBeInTheDocument();
    expect(screen.getByText('Reference Images (3)')).toBeInTheDocument();
    expect(screen.getByText('Associated Batches (1)')).toBeInTheDocument();
  });

  it('renders BatchesPage with search, filters, and Create Batch modal', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderRoute(<BatchesPage />, '/batches', '/batches');

    expect(await screen.findByText('BATCH-2026-1218-A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Create Batch/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Create Production Batch')).toBeInTheDocument();
  });

  it('renders BatchDetailPage with associated inspections and Inspect Unit link', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const batch = SYNTHETIC_BATCHES[0];

    renderRoute(<BatchDetailPage />, `/batches/${batch.batch_id}`, '/batches/:batchId');

    expect(
      await screen.findByRole('heading', { name: batch.batch_code }),
    ).toBeInTheDocument();
    expect(screen.getByText('Associated Inspections (4)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Inspect Unit in Batch/i })).toBeInTheDocument();
  });

  it('validates New Inspection upload form and supports inline Batch creation modal', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderRoute(<ContinuousScanPage />, '/inspections/new', '/inspections/new');

    expect(await screen.findByText(/10ml Amber Borosilicate Vial/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Start Inspection/i }));
    expect(
      await screen.findByText(/Upload or capture a product image before starting inspection/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /New Batch/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('renders InspectionResultPage with zoom controls, bounding boxes, score breakdown, and HumanReviewPanel validation', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const inspection = SYNTHETIC_INSPECTIONS[0];

    renderRoute(
      <InspectionResultPage />,
      `/inspections/${inspection.inspection_id}`,
      '/inspections/:inspectionId',
    );

    expect(await screen.findByText(`Unit ${inspection.serial_number}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeInTheDocument();
    expect(screen.getByText('Defect Breakdown & Coordinates')).toBeInTheDocument();
    expect(screen.getByText('Human-in-the-Loop Quality Review')).toBeInTheDocument();

    // Verify dynamic field reveal when selecting "Correct Defect Type" and validation on empty reason
    fireEvent.click(screen.getByRole('button', { name: /Correct Defect Type/i }));
    expect(screen.getByLabelText(/Corrected Defect Type/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Submit Human Review/i }));
    await waitFor(() => {
      expect(screen.getByText(/Provide reviewer notes or justification/i)).toBeInTheDocument();
    });
  });
});
