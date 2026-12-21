import { memo, useEffect, useRef } from 'react';
import { perfMonitor } from '../services/perfMonitor';

/**
 * Zero-Rerender Floating Live FPS HUD Pill (ARCH-TELEMETRY-RING)
 * Updates strictly via direct DOM refs every 250ms with zero React state churn.
 */
export const FpsHudOverlay = memo(function FpsHudOverlay({
  visible,
  topMode = false,
}: {
  visible: boolean;
  topMode?: boolean;
}) {
  const fpsValRef = useRef<HTMLSpanElement | null>(null);
  const msValRef = useRef<HTMLSpanElement | null>(null);
  const ctxValRef = useRef<HTMLSpanElement | null>(null);
  const dotRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!visible) return;

    const paint = () => {
      const snap = perfMonitor.getSnapshot();
      const fps = snap.fps;
      const target = snap.detectedRefreshHz;
      const color = fps >= target * 0.88 ? '#30D158' : fps >= target * 0.58 ? '#FF9F0A' : '#FF375F';

      if (fpsValRef.current) {
        fpsValRef.current.textContent = `${fps} FPS`;
        fpsValRef.current.style.color = color;
      }
      if (dotRef.current) {
        dotRef.current.style.backgroundColor = color;
      }
      if (msValRef.current) {
        msValRef.current.textContent = `${snap.lastFrameMs.toFixed(1)}ms`;
      }
      if (ctxValRef.current) {
        ctxValRef.current.textContent = `${snap.activeContextLabel} · ${target}Hz`;
      }
    };

    paint();
    const id = window.setInterval(paint, 300);
    return () => window.clearInterval(id);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute z-[90] flex justify-end"
      style={
        topMode
          ? {
              top: 'calc(env(safe-area-inset-top) + 60px)',
              right: '12px',
            }
          : {
              bottom: 'calc(env(safe-area-inset-bottom) + 78px)',
              right: '12px',
            }
      }
    >
      <div
        dir="ltr"
        className="flex h-[24px] items-center gap-2 rounded-full border border-white/15 px-2.5 text-[10px] font-bold tracking-tight text-white shadow-lg tabular-nums"
        style={{
          backgroundColor: 'rgba(14, 14, 18, 0.92)',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
        }}
      >
        <span ref={dotRef} className="h-1.5 w-1.5 rounded-full bg-[#30D158]" />
        <span ref={fpsValRef} className="text-[#30D158]">
          60 FPS
        </span>
        <span className="h-2.5 w-px bg-white/20" />
        <span ref={msValRef} className="text-white/80">
          16.6ms
        </span>
        <span className="h-2.5 w-px bg-white/20" />
        <span ref={ctxValRef} dir="rtl" className="max-w-[120px] truncate text-white/70 font-semibold">
          فید
        </span>
      </div>
    </div>
  );
});
