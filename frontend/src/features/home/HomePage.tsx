import { useCallback, useEffect, useRef } from 'react';
import { useScopedEntrance, useScrollCardReveal } from '@/lib/animations/gsapMotion';
import { FeaturesSection } from './components/FeaturesSection';
import { HeroSection } from './components/HeroSection';
import { HomeNavbar } from './components/HomeNavbar';
import { HowItWorksSection } from './components/HowItWorksSection';
import { InspectionPreviewSection } from './components/InspectionPreviewSection';
import { TrustStrip } from './components/TrustStrip';
import { FinalCtaSection, HomeFooter } from './components/WhyInspectraSection';

export function HomePage() {
  const pageScopeRef = useRef<HTMLDivElement>(null);

  useScopedEntrance(pageScopeRef, '.gsap-hero-reveal', {
    y: 14,
    duration: 0.45,
    stagger: 0.06,
  });

  useScrollCardReveal(pageScopeRef, '.gsap-feature-reveal');

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'INSPECTRA — See Defects. Ensure Quality.';
    return () => {
      document.title = previousTitle;
    };
  }, []);

  const scrollToSection = useCallback((targetId: string) => {
    const element = document.getElementById(targetId);
    if (element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  return (
    <div ref={pageScopeRef} className="min-h-screen bg-[#F8FAF5] text-[#2E312E]">
      <HomeNavbar onNavigateSection={scrollToSection} />

      <main>
        <HeroSection onExploreFeatures={() => scrollToSection('features')} />
        <TrustStrip />
        <FeaturesSection />
        <HowItWorksSection />
        <InspectionPreviewSection />
        <FinalCtaSection />
      </main>

      <HomeFooter onNavigateSection={scrollToSection} />
    </div>
  );
}
