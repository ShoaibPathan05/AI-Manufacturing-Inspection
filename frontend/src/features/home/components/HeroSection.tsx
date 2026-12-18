import {
  ArrowRight,
  BarChart3,
  Camera,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import heroVialConveyorImg from '@/assets/home/hero-vial-conveyor.jpg';
import conveyorBgVideo from '@/assets/videos/conveyor-background.mp4';
import { useAuth } from '@/hooks/useAuth';

export function HeroSection({
  onExploreFeatures,
}: {
  onExploreFeatures: () => void;
}) {
  const { enterDemoMode } = useAuth();
  const navigate = useNavigate();
  const desktopVideoRef = useRef<HTMLVideoElement>(null);
  const mobileVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPlayback = () => {
      [desktopVideoRef.current, mobileVideoRef.current].forEach((vid) => {
        if (!vid) return;
        if (mq.matches) {
          vid.pause();
        } else if (typeof vid.play === 'function') {
          void Promise.resolve(vid.play()).catch(() => {});
        }
      });
    };
    syncPlayback();
    mq.addEventListener?.('change', syncPlayback);
    return () => mq.removeEventListener?.('change', syncPlayback);
  }, []);

  const handleViewDemo = () => {
    enterDemoMode();
    navigate('/demo/dashboard');
  };

  return (
    <section
      id="home"
      className="relative overflow-hidden bg-[#F8FAF5] pb-12 pt-8 sm:pb-16 sm:pt-12 lg:pb-20 lg:pt-14"
    >
      {/* Full-bleed looping conveyor video background on desktop (left ~45% seamlessly fades into #F8FAF5) */}
      <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-full lg:block" aria-hidden="true">
        <div className="relative mx-auto h-full max-w-[1440px]">
          <video
            ref={desktopVideoRef}
            src={conveyorBgVideo}
            poster={heroVialConveyorImg}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            aria-hidden="true"
            className="h-full w-full object-cover object-right"
          />
          {/* Seamless off-white atmospheric gradient protecting headline contrast */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, #F8FAF5 0%, #F8FAF5 37%, rgba(248,250,245,0.82) 48%, rgba(248,250,245,0.08) 62%, transparent 78%)',
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-20"
            style={{
              background: 'linear-gradient(to top, #F8FAF5 0%, transparent 100%)',
            }}
          />
        </div>
      </div>

      {/* Subtle ambient leaf curve glow on top-left */}
      <div
        className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-[#CEE6D3]/35 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
          {/* Left Column: Editorial Headline & Primary Actions */}
          <div className="lg:col-span-6 lg:py-8">
            <h1 className="gsap-hero-reveal font-display text-4xl font-bold tracking-tight text-[#004926] sm:text-5xl lg:text-[3.5rem] lg:leading-[1.06]">
              See every defect.
              <br />
              <span className="text-[#14291E]">Protect every</span>
              <br />
              <span className="text-[#982D00]">product.</span>
            </h1>

            <p className="gsap-hero-reveal mt-5 max-w-md text-base leading-relaxed text-[#4E6354] sm:text-[17px]">
              AI-powered visual inspection built for precision, consistency, and faster
              manufacturing quality control.
            </p>

            {/* Primary CTA Row matching Reference 1 + Demo Access */}
            <div className="gsap-hero-reveal mt-7 flex flex-wrap items-center gap-3">
              <Link
                to="/login?mode=signup"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#004926] px-6 text-sm font-semibold text-white shadow-card transition-colors hover:bg-[#1B5E3A]"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              <button
                type="button"
                onClick={onExploreFeatures}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#707977]/35 bg-white/90 px-5 text-sm font-semibold text-[#1A2920] shadow-card transition-colors hover:border-[#004926]/40 hover:bg-[#ECEFE9] hover:text-[#004926]"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#004926] text-white">
                  <Play className="ml-0.5 h-2.5 w-2.5 fill-current" aria-hidden="true" />
                </span>
                <span>Explore Platform</span>
              </button>

              <button
                type="button"
                onClick={handleViewDemo}
                className="inline-flex h-11 items-center justify-center rounded-full px-3 text-sm font-semibold text-[#004926] underline-offset-4 transition-colors hover:bg-[#CEE6D3]/50 hover:underline"
              >
                View Demo →
              </button>
            </div>

            {/* 3 Capability Strip Icons below CTAs matching Reference 1 */}
            <div className="gsap-hero-reveal mt-10 flex flex-wrap items-center gap-y-3 border-t border-[#707977]/20 pt-5 text-xs font-medium text-[#2E312E] sm:gap-x-0">
              <div className="flex items-center gap-2 pr-5 sm:border-r sm:border-[#707977]/25">
                <Camera className="h-4 w-4 text-[#004926]" aria-hidden="true" />
                <span>Visual inspection</span>
              </div>
              <div className="flex items-center gap-2 pr-5 sm:border-r sm:border-[#707977]/25 sm:px-5">
                <ShieldCheck className="h-4 w-4 text-[#004926]" aria-hidden="true" />
                <span>Defect localization</span>
              </div>
              <div className="flex items-center gap-2 sm:pl-5">
                <BarChart3 className="h-4 w-4 text-[#004926]" aria-hidden="true" />
                <span>Quality intelligence</span>
              </div>
            </div>
          </div>

          {/* Right Column: Clean Visual Window for Background Conveyor Video */}
          <div className="gsap-hero-reveal relative lg:col-span-6">
            <div className="relative overflow-hidden rounded-2xl border border-[#707977]/20 bg-[#ECEFE9] shadow-elevated lg:min-h-[410px] lg:border-0 lg:bg-transparent lg:shadow-none">
              <video
                ref={mobileVideoRef}
                src={conveyorBgVideo}
                poster={heroVialConveyorImg}
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                aria-label="Automated overhead conveyor line inspection video"
                className="aspect-[16/10] w-full object-cover object-right lg:hidden"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
