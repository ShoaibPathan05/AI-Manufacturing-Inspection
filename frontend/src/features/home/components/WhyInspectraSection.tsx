import { ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { InspectraLogo } from './InspectraLogo';

export function FinalCtaSection() {
  const { enterDemoMode } = useAuth();
  const navigate = useNavigate();

  const handleOpenDemo = () => {
    enterDemoMode();
    navigate('/demo/dashboard');
  };

  return (
    <section className="bg-[#F8FAF5] py-10 sm:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Rounded dark forest-green industrial banner matching Reference 1 */}
        <div className="gsap-feature-reveal relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#004926] via-[#0B5130] to-[#1B5E3A] px-6 py-10 shadow-elevated sm:px-12 sm:py-12">
          {/* Decorative left golden-mint curved arcs */}
          <svg
            viewBox="0 0 260 180"
            className="pointer-events-none absolute -left-8 top-0 h-full w-64 opacity-30"
            aria-hidden="true"
          >
            <path
              d="M0 10 C110 35, 130 140, 20 180"
              fill="none"
              stroke="#D4A656"
              strokeWidth="1.2"
            />
            <path
              d="M-20 40 C95 65, 115 160, 10 190"
              fill="none"
              stroke="#92D5A8"
              strokeWidth="1"
            />
          </svg>

          {/* Subtle industrial facility silhouette on right edge */}
          <svg
            viewBox="0 0 420 160"
            className="pointer-events-none absolute bottom-0 right-0 hidden h-full w-80 text-[#92D5A8]/15 md:block"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M40 160V95h38v65H40zm48 0V68h50v92H88zm60 0V48h26v112h-26zm34 0V82h42v78h-42zm52 0V56h20v104h-20zm28 0V90h48v70h-48zm56 0V36h14v124h-14zm22 0V74h46v86h-46z" />
          </svg>

          <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-xl">
              <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Make every inspection count.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#CEE6D3] sm:text-base">
                Smarter inspection. Higher quality. A more reliable tomorrow.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/login?mode=signup"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-[#004926] shadow-card transition-colors hover:bg-[#CEE6D3]"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              <button
                type="button"
                onClick={handleOpenDemo}
                className="inline-flex h-11 items-center justify-center rounded-full border border-white/30 bg-white/10 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
              >
                View Demo
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function HomeFooter({
  onNavigateSection,
}: {
  onNavigateSection: (targetId: string) => void;
}) {
  const { enterDemoMode } = useAuth();
  const navigate = useNavigate();

  return (
    <footer className="border-t border-[#707977]/20 bg-[#ECEFE9]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-start">
          <div className="max-w-md">
            <InspectraLogo showTagline />
            <p className="mt-3 text-xs leading-relaxed text-[#4E6354] sm:text-sm">
              An intelligent manufacturing quality inspection platform using computer vision to
              detect product defects, evaluate quality scores, and maintain traceable inspection
              records.
            </p>
          </div>

          <div className="flex flex-wrap gap-10">
            <div>
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[#14291E]">
                Platform
              </h3>
              <ul className="mt-3 space-y-2 text-xs font-medium text-[#4E6354] sm:text-sm">
                <li>
                  <a
                    href="#features"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigateSection('features');
                    }}
                    className="hover:text-[#004926]"
                  >
                    Features
                  </a>
                </li>
                <li>
                  <a
                    href="#how-it-works"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigateSection('how-it-works');
                    }}
                    className="hover:text-[#004926]"
                  >
                    How It Works
                  </a>
                </li>
                <li>
                  <a
                    href="#analytics"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigateSection('analytics');
                    }}
                    className="hover:text-[#004926]"
                  >
                    Quality Analytics
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[#14291E]">
                Access
              </h3>
              <ul className="mt-3 space-y-2 text-xs font-medium text-[#4E6354] sm:text-sm">
                <li>
                  <Link to="/login" className="hover:text-[#004926]">
                    Login
                  </Link>
                </li>
                <li>
                  <Link to="/login?mode=signup" className="hover:text-[#004926]">
                    Get Started
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      enterDemoMode();
                      navigate('/demo/dashboard');
                    }}
                    className="font-medium text-[#004926] hover:underline"
                  >
                    Explore Demo
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-2 border-t border-[#707977]/20 pt-5 text-xs text-[#4E6354] sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} INSPECTRA. Manufacturing Quality Inspection Platform.</p>
          <p className="font-mono text-[11px] text-[#707977]">See Defects. Ensure Quality.</p>
        </div>
      </div>
    </footer>
  );
}
