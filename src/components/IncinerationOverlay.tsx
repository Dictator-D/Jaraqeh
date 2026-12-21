import { useEffect, useRef } from 'react';
import { frameScheduler } from '../services/frameScheduler';
import { perfMonitor } from '../services/perfMonitor';

interface IncinerationOverlayProps {
  id: string;
  cardRef: React.RefObject<HTMLDivElement | null>;
  cardBodyRef: React.RefObject<HTMLDivElement | null>;
  curtainRef: React.RefObject<HTMLDivElement | null>;
  trashMouthOffset?: { x: number; y: number } | null;
  onBurnComplete: () => void;
}

interface BurnSpark {
  active: boolean;
  kind: 0 | 1; // 0 = ember dot, 1 = ash flake
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

const PAD_LEFT = 8;
const PAD_RIGHT = 8;
const PAD_TOP = 16;
const PAD_BOTTOM = 8;
const BURN_MS = 760;
const MAX_SPARKS = 16;
const EMBER_COLORS = ['#FFF7ED', '#FFD60A', '#FF9F0A', '#FF453A'];
const ASH_COLORS = ['#52525B', '#3F3F46'];

/**
 * Ultra-Light Incineration Overlay (< 2ms/frame on mobile GPUs).
 * - Zero radial gradients, zero offscreen sprites, zero save/translate/rotate/restore.
 * - Pure-GPU solid #000000 curtain swept LTR via scaleX().
 * - <= 16 tiny flat embers/ash rectangles + single thin crisp flame seam.
 */
export function IncinerationOverlay({
  id,
  cardRef,
  cardBodyRef,
  curtainRef,
  onBurnComplete,
}: IncinerationOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const doneRef = useRef(onBurnComplete);
  doneRef.current = onBurnComplete;

  useEffect(() => {
    const canvas = canvasRef.current;
    const cardEl = cardRef.current;
    const bodyEl = cardBodyRef.current;
    const curtainEl = curtainRef.current;
    if (!canvas || !cardEl || !bodyEl || !curtainEl) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) {
      doneRef.current();
      return;
    }

    const rect = cardEl.getBoundingClientRect();
    const cardW = Math.max(120, rect.width);
    const cardH = Math.max(60, rect.height);
    const totalW = cardW + PAD_LEFT + PAD_RIGHT;
    const totalH = cardH + PAD_TOP + PAD_BOTTOM;

    // Hard cap DPR to 1.0 on this short transient effect for guaranteed < 2ms raster
    const dpr = 1;
    canvas.width = Math.floor(totalW * dpr);
    canvas.height = Math.floor(totalH * dpr);
    canvas.style.width = `${totalW}px`;
    canvas.style.height = `${totalH}px`;

    const pool: BurnSpark[] = Array.from({ length: MAX_SPARKS }, () => ({
      active: false,
      kind: 0,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 2,
      life: 0,
      maxLife: 1,
      color: '#FF9F0A',
    }));
    let cursor = 0;

    const spawn = (kind: 0 | 1, x: number, y: number, vx: number, vy: number, size: number, maxLife: number, color: string) => {
      const slot = pool[cursor];
      cursor = (cursor + 1) % MAX_SPARKS;
      slot.active = true;
      slot.kind = kind;
      slot.x = x;
      slot.y = y;
      slot.vx = vx;
      slot.vy = vy;
      slot.size = size;
      slot.life = 0;
      slot.maxLife = maxLife;
      slot.color = color;
    };

    const prevContext = perfMonitor.getSnapshot().activeContext;
    const prevContextLabel = perfMonitor.getSnapshot().activeContextLabel;
    perfMonitor.setActiveContext('drafts-burn', 'سوختن کارت');

    let elapsedMs = 0;
    let finished = false;
    let burnCompleted = false;
    let tailMs = 0;

    const unregister = frameScheduler.registerTask(`incinerate:${id}`, 'render', (_now, rawDt) => {
      const dt = Math.min(rawDt, 0.05);
      elapsedMs += dt * 1000;

      ctx.clearRect(0, 0, totalW, totalH);

      const rawP = Math.max(0, Math.min(1, elapsedMs / BURN_MS));
      const p = rawP * (2 - rawP); // snappy ease-out

      if (!burnCompleted) {
        // Pure-GPU compositor erase curtain
        curtainEl.style.transform = `scaleX(${p})`;

        const burnX = PAD_LEFT + p * cardW;
        // Single crisp two-layer vertical ember seam (zero sin loops / polygons)
        ctx.fillStyle = '#FF453A';
        ctx.fillRect(burnX - 5, PAD_TOP, 8, cardH);
        ctx.fillStyle = '#FFD60A';
        ctx.fillRect(burnX - 1, PAD_TOP + 2, 3, cardH - 4);

        if (Math.random() < 0.45) {
          spawn(
            0,
            burnX + (Math.random() - 0.3) * 4,
            PAD_TOP + Math.random() * cardH,
            18 + Math.random() * 56,
            -26 - Math.random() * 48,
            2.5 + Math.random() * 2,
            0.28 + Math.random() * 0.22,
            EMBER_COLORS[(Math.random() * EMBER_COLORS.length) | 0]
          );
        }
        if (Math.random() < 0.22) {
          spawn(
            1,
            burnX - 4,
            PAD_TOP + Math.random() * cardH,
            -20 - Math.random() * 28,
            -8 + Math.random() * 26,
            3.2 + Math.random() * 2,
            0.35 + Math.random() * 0.25,
            ASH_COLORS[(Math.random() * ASH_COLORS.length) | 0]
          );
        }

        if (rawP >= 1) {
          burnCompleted = true;
          curtainEl.style.transform = 'scaleX(1)';
          bodyEl.style.opacity = '0';
          doneRef.current();
        }
      }

      let aliveCount = 0;
      for (let i = 0; i < MAX_SPARKS; i++) {
        const pt = pool[i];
        if (!pt.active) continue;
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          pt.active = false;
          continue;
        }
        aliveCount += 1;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        const alpha = 1 - pt.life / pt.maxLife;
        ctx.globalAlpha = pt.kind === 0 ? alpha : alpha * 0.7;
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x, pt.y, pt.size, pt.kind === 0 ? pt.size : pt.size * 0.6);
      }
      ctx.globalAlpha = 1;

      if (burnCompleted) {
        tailMs += dt * 1000;
        if (aliveCount === 0 || tailMs > 240) {
          finished = true;
          unregister();
        }
      }
    });

    return () => {
      if (!finished) unregister();
      canvas.width = 0;
      canvas.height = 0;
      perfMonitor.setActiveContext(prevContext, prevContextLabel);
    };
  }, [id, cardRef, cardBodyRef, curtainRef]);

  return (
    <div
      dir="ltr"
      aria-hidden="true"
      className="pointer-events-none absolute z-30"
      style={{
        left: -PAD_LEFT,
        right: -PAD_RIGHT,
        top: -PAD_TOP,
        bottom: -PAD_BOTTOM,
      }}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
