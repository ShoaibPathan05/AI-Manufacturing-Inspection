import { ArrowRight, BarChart3, Camera, Check, ClipboardList, Search } from 'lucide-react';
import featureCameraLensImg from '@/assets/home/feature-camera-lens.jpg';
import featureMetalScratchImg from '@/assets/home/feature-metal-scratch.jpg';

const MINI_CHART_BARS = [
  { label: 'M', height: 54, highlight: false },
  { label: 'T', height: 68, highlight: false },
  { label: 'W', height: 76, highlight: false },
  { label: 'T', height: 62, highlight: false },
  { label: 'F', height: 86, highlight: true },
  { label: 'S', height: 58, highlight: false },
  { label: 'S', height: 82, highlight: false },
];

export function FeaturesSection() {
  const scrollToHowItWorks = () => {
    const target = document.getElementById('how-it-works');
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <section id="features" className="scroll-mt-20 bg-[#F8FAF5] py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
          {/* Left Narrative Column matching Reference 1 */}
          <div className="gsap-feature-reveal lg:col-span-4">
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#14291E] sm:text-[2.15rem] sm:leading-[1.12]">
              Quality control,
              <br />
              <span className="text-[#982D00]">made intelligent</span>
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#4E6354]">
              From real-time inspection to detailed analytics, Inspectra gives you complete
              control over your product quality.
            </p>
            <div className="mt-6">
              <button
                type="button"
                onClick={scrollToHowItWorks}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#004926] px-5 text-xs font-semibold text-white shadow-card transition-colors hover:bg-[#1B5E3A]"
              >
                <span>Explore Features</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Right 4-Card Visual Feature Grid matching Reference 1 */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8 lg:grid-cols-4">
            {/* Card 1: Live camera inspection */}
            <article className="gsap-feature-reveal group overflow-hidden rounded-2xl border border-[#707977]/20 bg-white shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-[#004926]/35 hover:shadow-elevated">
              <div className="relative h-32 overflow-hidden bg-[#ECEFE9]">
                <img
                  src={featureCameraLensImg}
                  alt="Industrial machine-vision camera lens"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <span className="absolute -bottom-3 left-4 flex h-8 w-8 items-center justify-center rounded-lg border border-white bg-[#CEE6D3] text-[#004926] shadow-card">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className="px-4 pb-5 pt-5">
                <h3 className="font-display text-sm font-bold leading-snug text-[#14291E]">
                  Live camera inspection
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#4E6354]">
                  Inspect products using real-time camera feed.
                </p>
              </div>
            </article>

            {/* Card 2: Precision defect detection (Brushed metal macro + red detection box) */}
            <article className="gsap-feature-reveal group overflow-hidden rounded-2xl border border-[#707977]/20 bg-white shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-[#004926]/35 hover:shadow-elevated">
              <div className="relative h-32 overflow-hidden bg-[#D5D8D6]">
                <img
                  src={featureMetalScratchImg}
                  alt="Macro brushed metal plate showing localized diagonal scratch inside a red detection box"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div
                  className="pointer-events-none absolute border-2 border-[#BA1A1A] bg-[#BA1A1A]/10"
                  style={{ left: '34%', top: '18%', width: '36%', height: '38%' }}
                  aria-hidden="true"
                />
                <span className="absolute -bottom-3 left-4 flex h-8 w-8 items-center justify-center rounded-lg border border-white bg-[#CEE6D3] text-[#004926] shadow-card">
                  <Search className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className="px-4 pb-5 pt-5">
                <h3 className="font-display text-sm font-bold leading-snug text-[#14291E]">
                  Precision defect detection
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#4E6354]">
                  Detect even the tiniest defects.
                </p>
              </div>
            </article>

            {/* Card 3: Product-level inspection history (Document card mockup) */}
            <article className="gsap-feature-reveal group overflow-hidden rounded-2xl border border-[#707977]/20 bg-white shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-[#004926]/35 hover:shadow-elevated">
              <div className="relative flex h-32 items-center justify-center overflow-hidden bg-[#ECEFE9] px-4 pt-3">
                <div className="w-full max-w-[146px] -rotate-2 rounded-lg border border-[#707977]/20 bg-white p-2.5 shadow-card transition-transform duration-200 group-hover:rotate-0">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[8px] font-bold tracking-wider text-[#203328]">
                      INSPECTRA
                    </span>
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#004926] text-white">
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    <span className="block h-1.5 w-3/4 rounded bg-[#ECEFE9]" />
                    <span className="block h-1.5 w-full rounded bg-[#ECEFE9]" />
                    <span className="block h-1.5 w-2/3 rounded bg-[#CEE6D3]" />
                  </div>
                </div>
                <span className="absolute -bottom-3 left-4 flex h-8 w-8 items-center justify-center rounded-lg border border-white bg-[#CEE6D3] text-[#004926] shadow-card">
                  <ClipboardList className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className="px-4 pb-5 pt-5">
                <h3 className="font-display text-sm font-bold leading-snug text-[#14291E]">
                  Product-level inspection history
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#4E6354]">
                  Keep detailed records for every product.
                </p>
              </div>
            </article>

            {/* Card 4: Actionable quality analytics (Bar chart visual) */}
            <article className="gsap-feature-reveal group overflow-hidden rounded-2xl border border-[#707977]/20 bg-white shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-[#004926]/35 hover:shadow-elevated">
              <div className="relative flex h-32 flex-col justify-end overflow-hidden bg-[#F8FAF5] px-4 pb-3 pt-4">
                {/* Horizontal hairline guide lines */}
                <div className="pointer-events-none absolute inset-x-4 top-6 space-y-4">
                  <div className="border-t border-dashed border-[#707977]/25" />
                  <div className="border-t border-dashed border-[#707977]/25" />
                  <div className="border-t border-dashed border-[#707977]/25" />
                </div>
                <div className="relative flex h-20 items-end justify-between gap-1.5">
                  {MINI_CHART_BARS.map((bar, idx) => (
                    <div
                      key={`${bar.label}-${idx}`}
                      className={`w-full rounded-t-sm transition-all duration-200 ${
                        bar.highlight ? 'bg-[#982D00]' : 'bg-[#1B5E3A]'
                      }`}
                      style={{ height: `${bar.height}%` }}
                    />
                  ))}
                </div>
                <span className="absolute -bottom-3 left-4 flex h-8 w-8 items-center justify-center rounded-lg border border-white bg-[#CEE6D3] text-[#004926] shadow-card">
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className="px-4 pb-5 pt-5">
                <h3 className="font-display text-sm font-bold leading-snug text-[#14291E]">
                  Actionable quality analytics
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#4E6354]">
                  Find trends and improve quality over time.
                </p>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
