import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { RefObject } from 'react';

gsap.registerPlugin(useGSAP, ScrollTrigger);

export interface EntranceOptions {
  y?: number;
  duration?: number;
  stagger?: number;
  delay?: number;
  dependencies?: unknown[];
}

/**
 * Animates elements inside a scoped container using GPU-composited transforms
 * and opacity, automatically respecting prefers-reduced-motion and cleaning up on unmount.
 */
export function useScopedEntrance(
  scopeRef: RefObject<HTMLElement | null>,
  selector: string,
  options: EntranceOptions = {},
) {
  const { y = 14, duration = 0.42, stagger = 0.06, delay = 0, dependencies = [] } = options;

  useGSAP(
    () => {
      const root = scopeRef.current;
      if (!root) return;
      const targets = root.querySelectorAll(selector);
      if (targets.length === 0) return;

      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        gsap.set(targets, { autoAlpha: 1, y: 0, clearProps: 'transform,opacity,visibility' });
        return;
      }

      const mm = gsap.matchMedia();
      mm.add(
        {
          reduceMotion: '(prefers-reduced-motion: reduce)',
          allowMotion: '(prefers-reduced-motion: no-preference)',
        },
        (context) => {
          const reduceMotion = Boolean(context.conditions?.reduceMotion);
          if (reduceMotion) {
            gsap.set(targets, { autoAlpha: 1, y: 0, clearProps: 'transform,opacity,visibility' });
            return;
          }

          gsap.fromTo(
            targets,
            { autoAlpha: 0, y },
            {
              autoAlpha: 1,
              y: 0,
              duration,
              delay,
              stagger,
              ease: 'power2.out',
              clearProps: 'transform,opacity,visibility',
            },
          );
        },
      );

      return () => mm.revert();
    },
    { scope: scopeRef, dependencies },
  );
}

/**
 * Scroll-triggered subtle card reveal using ScrollTrigger.batch with proper
 * reduced-motion and React unmount cleanup.
 */
export function useScrollCardReveal(
  scopeRef: RefObject<HTMLElement | null>,
  selector: string,
  dependencies: unknown[] = [],
) {
  useGSAP(
    () => {
      const root = scopeRef.current;
      if (!root) return;
      const targets = Array.from(root.querySelectorAll<HTMLElement>(selector));
      if (targets.length === 0) return;

      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        gsap.set(targets, { autoAlpha: 1, y: 0, clearProps: 'transform,opacity,visibility' });
        return;
      }

      const mm = gsap.matchMedia();
      mm.add(
        {
          reduceMotion: '(prefers-reduced-motion: reduce)',
          allowMotion: '(prefers-reduced-motion: no-preference)',
        },
        (context) => {
          if (context.conditions?.reduceMotion) {
            gsap.set(targets, { autoAlpha: 1, y: 0, clearProps: 'transform,opacity,visibility' });
            return;
          }

          gsap.set(targets, { autoAlpha: 0, y: 14 });
          ScrollTrigger.batch(targets, {
            start: 'top 90%',
            once: true,
            onEnter: (batch) => {
              gsap.to(batch, {
                autoAlpha: 1,
                y: 0,
                duration: 0.4,
                stagger: 0.06,
                ease: 'power2.out',
                overwrite: true,
                clearProps: 'transform,opacity,visibility',
              });
            },
          });
          ScrollTrigger.refresh();
        },
      );

      return () => mm.revert();
    },
    { scope: scopeRef, dependencies },
  );
}

/**
 * Animates modal backdrop & dialog panel entrance when `open` transitions to true.
 */
export function useModalEntrance(
  open: boolean,
  backdropRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLElement | null>,
) {
  useGSAP(
    () => {
      if (!open) return;
      const backdrop = backdropRef.current;
      const panel = panelRef.current;
      if (!backdrop || !panel) return;

      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        gsap.set([backdrop, panel], { autoAlpha: 1, y: 0, scale: 1 });
        return;
      }

      const mm = gsap.matchMedia();
      mm.add(
        {
          reduceMotion: '(prefers-reduced-motion: reduce)',
          allowMotion: '(prefers-reduced-motion: no-preference)',
        },
        (context) => {
          if (context.conditions?.reduceMotion) {
            gsap.set([backdrop, panel], { autoAlpha: 1, y: 0, scale: 1 });
            return;
          }

          gsap.fromTo(
            backdrop,
            { autoAlpha: 0 },
            { autoAlpha: 1, duration: 0.18, ease: 'power1.out' },
          );
          gsap.fromTo(
            panel,
            { autoAlpha: 0, y: 12, scale: 0.985 },
            {
              autoAlpha: 1,
              y: 0,
              scale: 1,
              duration: 0.24,
              ease: 'power2.out',
              clearProps: 'transform,opacity,visibility',
            },
          );
        },
      );

      return () => mm.revert();
    },
    { scope: backdropRef, dependencies: [open] },
  );
}

/**
 * Animates an optical scan-beam line ONLY while `active` is true (live connected
 * camera actively scanning a detected object). Kills immediately when idle or disconnected.
 */
export function useScanBeamAnimation(
  beamRef: RefObject<HTMLElement | null>,
  active: boolean,
) {
  useGSAP(
    () => {
      const el = beamRef.current;
      if (!el || !active) return;

      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return;
      }

      const mm = gsap.matchMedia();
      mm.add(
        {
          reduceMotion: '(prefers-reduced-motion: reduce)',
          allowMotion: '(prefers-reduced-motion: no-preference)',
        },
        (context) => {
          if (context.conditions?.reduceMotion) {
            gsap.set(el, { autoAlpha: 0.7 });
            return;
          }

          gsap.fromTo(
            el,
            { yPercent: 0, autoAlpha: 0.85 },
            {
              yPercent: 420,
              autoAlpha: 0.95,
              duration: 1.45,
              ease: 'power1.inOut',
              repeat: -1,
              yoyo: true,
            },
          );
        },
      );

      return () => mm.revert();
    },
    { scope: beamRef, dependencies: [active] },
  );
}

/**
 * Smooth entrance animation for chart containers when analytical views mount or filter updates.
 */
export function useChartReveal(
  scopeRef: RefObject<HTMLElement | null>,
  selector: string,
  dependencies: unknown[] = [],
) {
  useGSAP(
    () => {
      const root = scopeRef.current;
      if (!root) return;
      const targets = root.querySelectorAll(selector);
      if (targets.length === 0) return;

      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        gsap.set(targets, { autoAlpha: 1, y: 0, clearProps: 'transform,opacity,visibility' });
        return;
      }

      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          targets,
          { autoAlpha: 0.4, y: 8 },
          {
            autoAlpha: 1,
            y: 0,
            duration: 0.35,
            stagger: 0.05,
            ease: 'power2.out',
            clearProps: 'transform,opacity,visibility',
          },
        );
      });

      return () => mm.revert();
    },
    { scope: scopeRef, dependencies },
  );
}

/**
 * Animates a numeric KPI counter smoothly toward `targetValue` without distorting
 * exact values (final rendered value always equals `targetValue`), with full GSAP cleanup.
 */
export function useAnimatedCounter(
  elementRef: RefObject<HTMLElement | null>,
  targetValue: number | null,
  options: { decimals?: number; suffix?: string; duration?: number } = {},
) {
  const { decimals = 0, suffix = '', duration = 0.55 } = options;

  useGSAP(
    () => {
      const el = elementRef.current;
      if (!el || targetValue === null || Number.isNaN(targetValue)) return;

      const formatVal = (val: number) => `${val.toFixed(decimals)}${suffix}`;

      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        el.textContent = formatVal(targetValue);
        return;
      }

      const mm = gsap.matchMedia();
      mm.add(
        {
          reduceMotion: '(prefers-reduced-motion: reduce)',
          allowMotion: '(prefers-reduced-motion: no-preference)',
        },
        (context) => {
          if (context.conditions?.reduceMotion) {
            el.textContent = formatVal(targetValue);
            return;
          }

          const proxy = { val: 0 };
          gsap.to(proxy, {
            val: targetValue,
            duration,
            ease: 'power2.out',
            onUpdate: () => {
              el.textContent = formatVal(proxy.val);
            },
            onComplete: () => {
              el.textContent = formatVal(targetValue);
            },
          });
        },
      );

      return () => mm.revert();
    },
    { dependencies: [targetValue, decimals, suffix, duration] },
  );
}
