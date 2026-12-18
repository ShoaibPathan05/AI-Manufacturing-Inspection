import { ArrowRight, ChevronDown, Menu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { InspectraLogo } from './InspectraLogo';

const PLATFORM_LINKS = [
  { label: 'Visual Inspection Viewport', targetId: 'home' },
  { label: 'Quality Analytics Preview', targetId: 'analytics' },
  { label: 'Automated Workflow', targetId: 'how-it-works' },
];

const INDUSTRY_ITEMS = [
  'Pharmaceutical Vials & Packaging',
  'Precision CNC & Metal Machining',
  'Automotive Assemblies',
  'Electronics & PCB Inspection',
];

export function HomeNavbar({
  onNavigateSection,
}: {
  onNavigateSection: (targetId: string) => void;
}) {
  const { enterDemoMode } = useAuth();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<'platform' | 'industries' | null>(null);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        setOpenDropdown(null);
      }
    };
    const handleClickOutside = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleSection = (targetId: string) => {
    setMobileMenuOpen(false);
    setOpenDropdown(null);
    onNavigateSection(targetId);
  };

  const handleOpenDemo = () => {
    setMobileMenuOpen(false);
    setOpenDropdown(null);
    enterDemoMode();
    navigate('/demo/dashboard');
  };

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 border-b border-[#707977]/15 bg-[#F8FAF5]/95 backdrop-blur-md"
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            handleSection('home');
          }}
          className="rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#004926]"
          aria-label="INSPECTRA Home"
        >
          <InspectraLogo />
        </a>

        {/* Desktop Center Navigation matching Reference 1 */}
        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {/* Platform Dropdown */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openDropdown === 'platform'}
              onClick={() =>
                setOpenDropdown((prev) => (prev === 'platform' ? null : 'platform'))
              }
              className="inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-sm font-medium text-[#2E312E] transition-colors hover:bg-[#ECEFE9] hover:text-[#004926]"
            >
              <span>Platform</span>
              <ChevronDown className="h-3.5 w-3.5 text-[#4E6354]" aria-hidden="true" />
            </button>

            {openDropdown === 'platform' ? (
              <div className="absolute left-0 top-full mt-2 w-60 rounded-2xl border border-[#707977]/20 bg-white p-2 shadow-elevated">
                {PLATFORM_LINKS.map((item) => (
                  <button
                    key={item.targetId}
                    type="button"
                    onClick={() => handleSection(item.targetId)}
                    className="block w-full rounded-xl px-3 py-2 text-left text-xs font-medium text-[#2E312E] transition-colors hover:bg-[#ECEFE9] hover:text-[#004926]"
                  >
                    {item.label}
                  </button>
                ))}
                <div className="my-1 border-t border-[#707977]/15" />
                <button
                  type="button"
                  onClick={handleOpenDemo}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#004926] transition-colors hover:bg-[#CEE6D3]/60"
                >
                  <span>Launch Interactive Demo</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>

          <a
            href="#features"
            onClick={(e) => {
              e.preventDefault();
              handleSection('features');
            }}
            className="rounded-full px-3.5 py-2 text-sm font-medium text-[#2E312E] transition-colors hover:bg-[#ECEFE9] hover:text-[#004926]"
          >
            Features
          </a>

          <a
            href="#how-it-works"
            onClick={(e) => {
              e.preventDefault();
              handleSection('how-it-works');
            }}
            className="rounded-full px-3.5 py-2 text-sm font-medium text-[#2E312E] transition-colors hover:bg-[#ECEFE9] hover:text-[#004926]"
          >
            How It Works
          </a>

          {/* Industries Dropdown */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openDropdown === 'industries'}
              onClick={() =>
                setOpenDropdown((prev) => (prev === 'industries' ? null : 'industries'))
              }
              className="inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-sm font-medium text-[#2E312E] transition-colors hover:bg-[#ECEFE9] hover:text-[#004926]"
            >
              <span>Industries</span>
              <ChevronDown className="h-3.5 w-3.5 text-[#4E6354]" aria-hidden="true" />
            </button>

            {openDropdown === 'industries' ? (
              <div className="absolute left-0 top-full mt-2 w-64 rounded-2xl border border-[#707977]/20 bg-white p-2 shadow-elevated">
                {INDUSTRY_ITEMS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => handleSection('benefits')}
                    className="block w-full rounded-xl px-3 py-2 text-left text-xs font-medium text-[#2E312E] transition-colors hover:bg-[#ECEFE9] hover:text-[#004926]"
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </nav>

        {/* Desktop Right Actions matching Reference 1 */}
        <div className="hidden items-center gap-4 md:flex">
          <Link
            to="/login"
            className="text-sm font-medium text-[#2E312E] transition-colors hover:text-[#004926]"
          >
            Log in
          </Link>
          <Link
            to="/login?mode=signup"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#004926] px-5 text-sm font-semibold text-white shadow-card transition-colors hover:bg-[#1B5E3A]"
          >
            <span>Get Started</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-expanded={mobileMenuOpen}
          aria-controls="home-mobile-nav"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#707977]/25 bg-white text-[#2E312E] transition-colors hover:bg-[#ECEFE9] md:hidden"
        >
          {mobileMenuOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen ? (
        <div
          id="home-mobile-nav"
          className="border-t border-[#707977]/20 bg-[#F8FAF5] px-4 pb-5 pt-3 shadow-elevated md:hidden"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            <a
              href="#home"
              onClick={(e) => {
                e.preventDefault();
                handleSection('home');
              }}
              className="rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#2E312E] hover:bg-[#ECEFE9] hover:text-[#004926]"
            >
              Platform
            </a>
            <a
              href="#features"
              onClick={(e) => {
                e.preventDefault();
                handleSection('features');
              }}
              className="rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#2E312E] hover:bg-[#ECEFE9] hover:text-[#004926]"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              onClick={(e) => {
                e.preventDefault();
                handleSection('how-it-works');
              }}
              className="rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#2E312E] hover:bg-[#ECEFE9] hover:text-[#004926]"
            >
              How It Works
            </a>
            <a
              href="#analytics"
              onClick={(e) => {
                e.preventDefault();
                handleSection('analytics');
              }}
              className="rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#2E312E] hover:bg-[#ECEFE9] hover:text-[#004926]"
            >
              Quality Analytics
            </a>
            <button
              type="button"
              onClick={handleOpenDemo}
              className="rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-[#004926] hover:bg-[#CEE6D3]/60"
            >
              View Demo
            </button>
          </nav>

          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[#707977]/20 pt-4">
            <Link
              to="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex h-10 items-center justify-center rounded-full border border-[#707977]/30 bg-white px-4 text-sm font-medium text-[#2E312E] hover:bg-[#ECEFE9]"
            >
              Login
            </Link>
            <Link
              to="/login?mode=signup"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#004926] px-4 text-sm font-semibold text-white hover:bg-[#1B5E3A]"
            >
              <span>Get Started</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}
