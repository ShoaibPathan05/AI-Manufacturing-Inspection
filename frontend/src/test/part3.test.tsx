import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { ContinuousScanPage } from '@/features/inspection/ContinuousScanPage';
import { InspectionResultPage } from '@/features/inspection/InspectionResultPage';
import { ProductDetailPage } from '@/features/products/ProductDetailPage';
import { ProductsPage } from '@/features/products/ProductsPage';
import { SYNTHETIC_INSPECTIONS, SYNTHETIC_PRODUCTS } from '@/lib/demo/syntheticData';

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

  it('renders ProductsPage with reconciled inspection totals, search, filters, card/table toggle, and Add Product modal', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderRoute(<ProductsPage />, '/demo/products', '/demo/products');

    expect((await screen.findAllByText('10ml Amber Borosilicate Vial')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/SKU-409 · 11111111/)).toBeInTheDocument();
    expect(screen.getByText('Total Inspections (Overview Match)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Card view' }));
    expect(screen.getAllByText('50ml Clear Sterile Glass Bottle').length).toBeGreaterThanOrEqual(1);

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
    expect(screen.getByText('Reference Images (4)')).toBeInTheDocument();
    expect(screen.getByText('Associated Batches (1)')).toBeInTheDocument();
  });

  it('validates video upload inside Continuous Video Inspection without removed manual product/batch fields', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    renderRoute(<ContinuousScanPage />, '/inspections/continuous', '/inspections/continuous');

    expect(screen.queryByLabelText(/Product Profile \*/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Production Batch/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Serial Number/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Barcode Value/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Operator Notes/i)).not.toBeInTheDocument();

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const badFile = new File(['bad'], 'corrupt.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(
      await screen.findByText(/Unsupported file format "corrupt.txt"/i),
    ).toBeInTheDocument();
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
