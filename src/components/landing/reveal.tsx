'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

type RevealProps = {
  children: ReactNode;
  className?: string;
  /** Delay before the transition starts, in ms. */
  delay?: number;
  /** Initial vertical offset in px. Keep small for a subtle feel. */
  y?: number;
};

/**
 * Reveals content when it scrolls into view. Renders fully visible on the
 * server / before hydration so content is never hidden from crawlers or no-JS.
 */
export function Reveal({ children, className, delay = 0, y = 14 }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'idle' | 'hidden' | 'shown'>('idle');

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setState('shown');
      return;
    }

    const reveal = () => {
      // Start hidden, then animate to shown on the next frame so the transition runs.
      setState('hidden');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setState('shown'));
      });
    };

    const rect = el.getBoundingClientRect();
    const inView = rect.top < window.innerHeight - 40 && rect.bottom > 0;
    if (inView) {
      reveal();
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        reveal();
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const style: CSSProperties | undefined =
    state === 'hidden'
      ? {
          opacity: 0,
          transform: `translate3d(0, ${y}px, 0)`,
        }
      : state === 'shown'
        ? {
            opacity: 1,
            transform: 'translate3d(0, 0, 0)',
            transition: `opacity 700ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms, transform 700ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms`,
          }
        : undefined;

  return (
    <div ref={ref} className={className} style={style}>
      {children}
    </div>
  );
}
