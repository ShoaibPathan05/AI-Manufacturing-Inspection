import { Activity, ArrowRight, Layers, ShieldAlert, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';

const BENEFITS = [
  {
    title: 'Consistent Inspection Standards',
    description:
      'Apply uniform visual inspection rules across shifts and operators without fatigue drift.',
    Icon: Layers,
  },
  {
    title: 'Traceable Unit History',
    description:
      'Record product images, localized defects, severity ratings, and human verification outcomes.',
    Icon: ShieldAlert,
  },
  {
    title: 'Actionable Quality Analytics',
    description:
      'Track defect category breakdowns, pass-rate shifts, and batch comparisons in one ledger.',
    Icon: Activity,
  },
  {
    title: 'Data-Driven Decisions',
    description:
      'Identify recurring defect anomalies early to adjust upstream tooling and calibration.',
    Icon: TrendingUp,
  },
];

const DEMO_CATEGORY_BARS = [
  { label: 'Scratches', count: 44, color: '#004926' },
  { label: 'Cracks', count: 29, color: '#BA1A1A' },
  { label: 'Dents', count: 18, color: '#982D00' },
  { label: 'Anomalies', count: 9, color: '#4E6354' },
];

export function InspectionPreviewSection() {
  const { enterDemoMode } = useAuth();

  return (
    <section
      id="analytics"
      className="scroll-mt-20 border-t border-[#707977]/15 bg-[#ECEFE9]/45 py-16 sm:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-start gap-8 lg:grid-cols-12">
          {/* Left: Quality Analytics Demonstration Card */}
          <div className="gsap-feature-reveal rounded-2xl border border-[#707977]/20 bg-white p-6 shadow-card lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#707977]/15 pb-3.5">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#004926]">
                  Quality Analytics & Decision Output
                </p>
                <h2 className="mt-0.5 font-display text-xl font-bold text-[#14291E]">
                  Defect Distribution & Disposition Preview
                </h2>
              </div>
              <span className="rounded-full border border-[#7F1F00]/25 bg-[#F8FAF5] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#7F1F00]">
                Static Demonstration Preview
              </span>
            </div>

            {/* Disposition Summary Pills */}
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-[#004926]/15 bg-[#CEE6D3]/50 p-3">
                <p className="font-mono text-[10px] font-semibold uppercase text-[#004926]">PASS</p>
                <p className="mt-1 font-display text-lg font-bold text-[#004926]">Released</p>
                <p className="text-[11px] text-[#4E6354]">Score ≥ Threshold</p>
              </div>
              <div className="rounded-xl border border-[#984500]/20 bg-[#FFF3E8] p-3">
                <p className="font-mono text-[10px] font-semibold uppercase text-[#984500]">
                  REVIEW
                </p>
                <p className="mt-1 font-display text-lg font-bold text-[#984500]">Audit Hold</p>
                <p className="text-[11px] text-[#4E6354]">Engineer Verification</p>
              </div>
              <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD5]/55 p-3">
                <p className="font-mono text-[10px] font-semibold uppercase text-[#BA1A1A]">FAIL</p>
                <p className="mt-1 font-display text-lg font-bold text-[#BA1A1A]">Rejected</p>
                <p className="text-[11px] text-[#4E6354]">Critical / Rule Fail</p>
              </div>
            </div>

            {/* Sample Defect Breakdown Bars */}
            <div className="mt-5 space-y-3 rounded-xl border border-[#707977]/15 bg-[#F8FAF5] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#14291E]">
                  Sample Defect Category Breakdown
                </span>
                <span className="font-mono text-[11px] text-[#4E6354]">Illustrative Data</span>
              </div>
              {DEMO_CATEGORY_BARS.map((item) => (
                <div key={item.label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-[#2E312E]">{item.label}</span>
                    <span className="font-mono font-semibold text-[#4E6354]">{item.count}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#ECEFE9]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${item.count}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#4E6354]">
                Inspect full interactive analytics in the live demo workspace.
              </span>
              <Link
                to="/demo/dashboard"
                onClick={() => enterDemoMode()}
                className="inline-flex items-center gap-1 font-semibold text-[#004926] hover:underline"
              >
                <span>Open Demo Analytics</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Right: Benefits of Automated Inspection */}
          <div id="benefits" className="scroll-mt-20 lg:col-span-6">
            <div className="gsap-feature-reveal">
              <span className="inline-flex items-center rounded-full border border-[#004926]/15 bg-[#CEE6D3]/70 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#004926]">
                Benefits of Automated Inspection
              </span>
              <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-[#14291E] sm:text-3xl">
                Engineered for Shop-Floor Reliability
              </h2>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {BENEFITS.map(({ title, description, Icon }) => (
                <div
                  key={title}
                  className="gsap-feature-reveal rounded-2xl border border-[#707977]/20 bg-white p-5 shadow-card transition-colors hover:border-[#004926]/35"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#CEE6D3] text-[#004926]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-3.5 font-display text-sm font-bold text-[#14291E]">{title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#4E6354]">{description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
