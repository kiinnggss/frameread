import { useCallback, useEffect, useRef, useState } from 'react';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function hasFinePointer(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false;
}

/**
 * Tracks page scroll depth for shrinking frosted sticky headers,
 * hairline scroll-progress bars, and floating Back-to-Top controls.
 */
export function useScrollProgress(compactThreshold = 28) {
  const [state, setState] = useState({ scrolled: false, progress: 0, showBackToTop: false });

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const y = window.scrollY || 0;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, y / maxScroll));
      setState({
        scrolled: y > compactThreshold,
        progress,
        showBackToTop: y > 360,
      });
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [compactThreshold]);

  return state;
}

/**
 * Subtle multi-layer pointer parallax for desktop hero stages.
 * Automatically returns {0, 0} on touch devices and reduced-motion.
 */
export function useHeroParallax() {
  const ref = useRef<HTMLElement | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const onMouseMove = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (!hasFinePointer() || prefersReducedMotion() || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    setOffset({ x: nx, y: ny });
  }, []);

  const onMouseLeave = useCallback(() => {
    setOffset({ x: 0, y: 0 });
  }, []);

  return { ref, offset, onMouseMove, onMouseLeave };
}

/**
 * Restrained magnetic pull for primary CTA buttons on fine pointers.
 */
export function useMagneticPull(strength = 5) {
  const [pos, setPos] = useState({ x: 0, y: 0 });

  const onMouseMove = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (!hasFinePointer() || prefersReducedMotion()) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = (e.clientX - (rect.left + rect.width / 2)) / Math.max(1, rect.width / 2);
      const ny = (e.clientY - (rect.top + rect.height / 2)) / Math.max(1, rect.height / 2);
      setPos({ x: nx * strength, y: ny * strength });
    },
    [strength],
  );

  const onMouseLeave = useCallback(() => {
    setPos({ x: 0, y: 0 });
  }, []);

  const style: React.CSSProperties =
    pos.x === 0 && pos.y === 0
      ? { transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)' }
      : {
          transform: `translate3d(${pos.x.toFixed(2)}px, ${pos.y.toFixed(2)}px, 0)`,
          transition: 'transform 90ms ease-out',
        };

  return { onMouseMove, onMouseLeave, style };
}

/**
 * Restrained 3D perspective tilt + moving specular glare for featured book covers.
 * Writes directly to CSS custom properties for smooth 60fps response without React churn.
 */
export function handleTiltMove(e: React.MouseEvent<HTMLElement>, maxDeg = 6): void {
  if (!hasFinePointer() || prefersReducedMotion()) return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
  const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
  const rx = (0.5 - py) * (maxDeg * 2);
  const ry = (px - 0.5) * (maxDeg * 2);
  el.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale3d(1.025, 1.025, 1.025)`;
  el.style.setProperty('--glare-x', `${(px * 100).toFixed(1)}%`);
  el.style.setProperty('--glare-y', `${(py * 100).toFixed(1)}%`);
  el.style.setProperty('--glare-opacity', '1');
}

export function handleTiltLeave(e: React.MouseEvent<HTMLElement>): void {
  const el = e.currentTarget;
  el.style.transform = '';
  el.style.setProperty('--glare-opacity', '0');
}

/**
 * Zero-rerender pointer coordinate tracking for dark cursor-spotlight cards.
 */
export function handleSpotlightMove(e: React.MouseEvent<HTMLElement>): void {
  if (!hasFinePointer() || prefersReducedMotion()) return;
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
}
