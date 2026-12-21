import { useEffect, useState } from 'react';

/**
 * Unified VisualViewport Keyboard Guard (ARCH-VIEWPORT-GUARD)
 * Measures mobile virtual keyboard inset without layout reflows so sheets
 * can lift their bottom composer bar strictly with GPU translate3d.
 */
export function useVisualViewportInset(active: boolean): number {
  const [insetPx, setInsetPx] = useState(0);

  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) {
      setInsetPx(0);
      return;
    }

    const vv = window.visualViewport;
    let rafId: number | null = null;

    const update = () => {
      rafId = null;
      const diff = window.innerHeight - (vv.height + vv.offsetTop);
      const next = diff > 40 ? Math.round(diff) : 0;
      setInsetPx((prev) => (Math.abs(prev - next) > 8 ? next : prev));
    };

    const schedule = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(update);
    };

    update();
    vv.addEventListener('resize', schedule, { passive: true });
    vv.addEventListener('scroll', schedule, { passive: true });

    return () => {
      vv.removeEventListener('resize', schedule);
      vv.removeEventListener('scroll', schedule);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [active]);

  return insetPx;
}
