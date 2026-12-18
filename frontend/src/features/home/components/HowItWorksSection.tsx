import { ArrowRight, BarChart3, Camera, Cpu, FileText } from 'lucide-react';

const STEPS = [
  {
    title: 'Capture',
    description: 'Get product images from camera or upload',
    Icon: Camera,
  },
  {
    title: 'Detect',
    description: 'AI finds defects with high accuracy',
    Icon: Cpu,
  },
  {
    title: 'Evaluate',
    description: 'Get quality score and insights',
    Icon: BarChart3,
  },
  {
    title: 'Report',
    description: 'Download detailed inspection reports',
    Icon: FileText,
  },
];

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 border-t border-[#707977]/10 bg-[#F8FAF5] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <h2 className="font-display text-3xl font-bold tracking-tight text-[#14291E] sm:text-[2.25rem]">
            From Capture to Quality
          </h2>
        </div>

        {/* 4 Connected Horizontal Steps on Desktop / Vertical Stack on Mobile matching Reference 1 */}
        <ol className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-4 md:gap-4">
          {STEPS.map(({ title, description, Icon }, index) => (
            <li key={title} className="gsap-feature-reveal relative flex flex-col items-center text-center">
              <div className="relative flex w-full items-center justify-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-full border border-[#004926]/10 bg-[#CEE6D3]/80 text-[#004926] shadow-card">
                  <Icon className="h-7 w-7" aria-hidden="true" />
                </div>

                {index < STEPS.length - 1 ? (
                  <ArrowRight
                    className="pointer-events-none absolute -right-3 top-1/2 hidden h-5 w-5 -translate-y-1/2 text-[#4E6354]/70 md:block"
                    aria-hidden="true"
                  />
                ) : null}
              </div>

              <h3 className="mt-5 font-display text-base font-bold text-[#14291E]">{title}</h3>
              <p className="mt-1.5 max-w-[180px] text-xs leading-relaxed text-[#4E6354]">
                {description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
