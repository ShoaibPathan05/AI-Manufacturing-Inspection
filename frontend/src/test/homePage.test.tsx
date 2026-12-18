import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { LoginPage } from '@/features/auth/LoginPage';
import { HomePage } from '@/features/home/HomePage';

function renderHomeWithRoutes() {
  return render(
    <MemoryRouter
      initialEntries={['/']}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AppProviders>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/demo/dashboard" element={<div>Demo Dashboard Route</div>} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  );
}

describe('INSPECTRA Public Home Page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders redesigned Reference 1 sections and brand messaging without backend calls', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderHomeWithRoutes();

    // Navbar & Hero
    expect(screen.getAllByText(/inspectra/i).length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /See every defect\.\s*Protect every\s*product\./i,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText('CRACK DETECTED')).not.toBeInTheDocument();
    expect(screen.queryByText('Confidence')).not.toBeInTheDocument();

    // 3 Value strip cards
    expect(screen.getByText('Catch defects early')).toBeInTheDocument();
    expect(screen.getByText('Inspect every product')).toBeInTheDocument();
    expect(screen.getByText('Turn findings into insights')).toBeInTheDocument();

    // Quality control, made intelligent + 4 visual feature cards
    expect(
      screen.getByRole('heading', { name: /Quality control,\s*made intelligent/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Live camera inspection')).toBeInTheDocument();
    expect(screen.getByText('Precision defect detection')).toBeInTheDocument();
    expect(screen.getByText('Product-level inspection history')).toBeInTheDocument();
    expect(screen.getByText('Actionable quality analytics')).toBeInTheDocument();

    // How It Works (4 steps: Capture -> Detect -> Evaluate -> Report)
    expect(
      screen.getByRole('heading', { name: 'From Capture to Quality' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Capture')).toBeInTheDocument();
    expect(screen.getByText('Detect')).toBeInTheDocument();
    expect(screen.getByText('Evaluate')).toBeInTheDocument();
    expect(screen.getByText('Report')).toBeInTheDocument();

    // Quality Analytics & Benefits + Final CTA
    expect(screen.getByText('Static Demonstration Preview')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Engineered for Shop-Floor Reliability' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Make every inspection count.' }),
    ).toBeInTheDocument();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('points Get Started links to signup (/login?mode=signup) and Login links to /login', () => {
    renderHomeWithRoutes();

    const loginLinks = screen.getAllByRole('link', { name: /^Log ?in$/i });
    const getStartedLinks = screen.getAllByRole('link', { name: /Get Started/i });

    expect(loginLinks.length).toBeGreaterThanOrEqual(2);
    expect(getStartedLinks.length).toBeGreaterThanOrEqual(3);

    for (const link of loginLinks) {
      expect(link).toHaveAttribute('href', '/login');
    }
    for (const link of getStartedLinks) {
      expect(link).toHaveAttribute('href', '/login?mode=signup');
    }
  });

  it('scrolls smoothly to features/workflow and launches isolated demo from View Demo', () => {
    renderHomeWithRoutes();

    const featuresEl = document.getElementById('features') as HTMLElement;
    const scrollFeaturesSpy = vi.fn();
    featuresEl.scrollIntoView = scrollFeaturesSpy;

    fireEvent.click(screen.getByRole('button', { name: /Explore Platform/i }));
    expect(scrollFeaturesSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });

    fireEvent.click(screen.getAllByRole('button', { name: /View Demo/i })[0]);
    expect(screen.getByText('Demo Dashboard Route')).toBeInTheDocument();
  });

  it('opens and closes mobile navigation drawer cleanly', () => {
    renderHomeWithRoutes();

    const toggle = screen.getByRole('button', { name: 'Open navigation menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Close navigation menu' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('navigation', { name: 'Mobile navigation' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).not.toBeInTheDocument();
  });
});
