import { Box, Clock, TrendingUp } from 'lucide-react';

const VALUE_CARDS = [
  {
    title: 'Catch defects early',
    detail: 'Prevent faulty products before they reach customers.',
    Icon: Clock,
  },
  {
    title: 'Inspect every product',
    detail: 'Ensure consistent quality across your production line.',
    Icon: Box,
  },
  {
    title: 'Turn findings into insights',
    detail: 'Make data-driven decisions for better manufacturing.',
    Icon: TrendingUp,
  },
];

export function TrustStrip() {
  return (
    <section
      aria-label="Core inspection value propositions"
      className="bg-[#F8FAF5] py-4 sm:py-6"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:gap-6">
          {VALUE_CARDS.map(({ title, detail, Icon }) => (
            <div
              key={title}
              className="gsap-feature-reveal flex items-center gap-4 rounded-2xl border border-[#707977]/15 bg-[#ECEFE9]/65 px-5 py-4 shadow-card transition-colors hover:border-[#004926]/25 hover:bg-white"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#CEE6D3]/85 text-[#004926]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold text-[#14291E]">{title}</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[#4E6354]">{detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
