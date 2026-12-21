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

interface BurnParticle {
  active: boolean;
  kind: 0 | 1 | 2; // 0 = ember spark, 1 = flaky ash, 2 = smoke plume
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  life: number;
  maxLife: number;
  color: string;
}

const PAD_LEFT = 12;
const PAD_RIGHT = 12;
const PAD_TOP = 38;
const PAD_BOTTOM = 14;
const IGNITE_MS = 120;
const BURN_MS = 1200;
const MAX_PARTICLES = 45;
const SPRITE_SIZE = 32;
const EMBER_COLORS = ['#FFF7ED', '#FFD60A', '#FF9F0A', '#FF453A'];
const ASH_COLORS = ['#3A3A40', '#52525B', '#27272A'];

/**
 * Self-contained physical Left-to-Right Fire, Ash & Smoke Incineration Overlay.
 * Strictly LTR (x = 0 -> cardWidth) regardless of dir="rtl".
 * Single DPR-capped canvas driven by Master Frame Scheduler with zero-GC particle pool
 * and pre-rendered 32x32 offscreen sprites for smoke & ember glows.
 */
export function IncinerationOverlay({
  id,
  cardRef,
  cardBodyRef,
  curtainRef,
  trashMouthOffset,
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

    // Pre-render ONE soft grey smoke puff sprite onto a 32x32 offscreen canvas once on mount
    const smokeSprite = document.createElement('canvas');
    smokeSprite.width = SPRITE_SIZE;
    smokeSprite.height = SPRITE_SIZE;
    const smokeCtx = smokeSprite.getContext('2d');
    if (smokeCtx) {
      const half = SPRITE_SIZE / 2;
      const sg = smokeCtx.createRadialGradient(half, half, 1, half, half, half);
      sg.addColorStop(0, 'rgba(175, 180, 190, 0.85)');
      sg.addColorStop(0.55, 'rgba(155, 160, 170, 0.42)');
      sg.addColorStop(1, 'rgba(140, 145, 155, 0)');
      smokeCtx.fillStyle = sg;
      smokeCtx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    }

    // Pre-render ONE bright orange-gold ember glow sprite onto a 32x32 offscreen canvas once on mount
    const emberSprite = document.createElement('canvas');
    emberSprite.width = SPRITE_SIZE;
    emberSprite.height = SPRITE_SIZE;
    const emberCtx = emberSprite.getContext('2d');
    if (emberCtx) {
      const half = SPRITE_SIZE / 2;
      const eg = emberCtx.createRadialGradient(half, half, 0.5, half, half, half);
      eg.addColorStop(0, 'rgba(255, 247, 237, 1)');
      eg.addColorStop(0.28, 'rgba(255, 214, 10, 0.95)');
      eg.addColorStop(0.62, 'rgba(255, 159, 10, 0.5)');
      eg.addColorStop(1, 'rgba(255, 69, 58, 0)');
      emberCtx.fillStyle = eg;
      emberCtx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    }

    // ARCH-FASTDOM-BATCH: Measure card geometry ONCE at ignition start
    const rect = cardEl.getBoundingClientRect();
    const cardW = Math.max(120, rect.width);
    const cardH = Math.max(60, rect.height);
    const totalW = cardW + PAD_LEFT + PAD_RIGHT;
    const totalH = cardH + PAD_TOP + PAD_BOTTOM;

    const dpr = Math.min(window.devicePixelRatio || 1, perfMonitor.getDprCap());
    canvas.width = Math.floor(totalW * dpr);
    canvas.height = Math.floor(totalH * dpr);
    canvas.style.width = `${totalW}px`;
    canvas.style.height = `${totalH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pScale = perfMonitor.getParticleScale();
    const pool: BurnParticle[] = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      pool.push({
        active: false,
        kind: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        rot: 0,
        vRot: 0,
        life: 0,
        maxLife: 1,
        color: '#FF9F0A',
      });
    }
    let cursor = 0;

    const spawn = (
      kind: 0 | 1 | 2,
      x: number,
      y: number,
      vx: number,
      vy: number,
      size: number,
      maxLife: number,
      color: string
    ) => {
      const slot = pool[cursor];
      cursor = (cursor + 1) % MAX_PARTICLES;
      slot.active = true;
      slot.kind = kind;
      slot.x = x;
      slot.y = y;
      slot.vx = vx;
      slot.vy = vy;
      slot.size = size;
      slot.rot = Math.random() * Math.PI * 2;
      slot.vRot = (Math.random() - 0.5) * 8;
      slot.life = 0;
      slot.maxLife = maxLife;
      slot.color = color;
    };

    // Launch 14 fiery ignition sparks from the open trash mouth toward physical LEFT edge (x = PAD_LEFT)
    const originX = trashMouthOffset ? PAD_LEFT + trashMouthOffset.x : PAD_LEFT + 28;
    const originY = trashMouthOffset ? PAD_TOP + trashMouthOffset.y : PAD_TOP + cardH - 18;
    for (let i = 0; i < 14; i++) {
      const targetY = PAD_TOP + 10 + Math.random() * (cardH - 20);
      const dist = Math.hypot(PAD_LEFT - originX, targetY - originY) || 1;
      const speed = (dist / 0.16) * (0.78 + Math.random() * 0.42);
      const vx = ((PAD_LEFT - originX) / dist) * speed + (Math.random() - 0.5) * 40;
      const vy = ((targetY - originY) / dist) * speed - 30 - Math.random() * 65;
      spawn(
        0,
        originX,
        originY,
        vx,
        vy,
        2.2 + Math.random() * 2.4,
        0.22 + Math.random() * 0.22,
        EMBER_COLORS[i % EMBER_COLORS.length]
      );
    }

    const prevContext = perfMonitor.getSnapshot().activeContext;
    const prevContextLabel = perfMonitor.getSnapshot().activeContextLabel;
    perfMonitor.setActiveContext('drafts-burn', 'سوختن کارت');

    let elapsedMs = 0;
    let finished = false;
    let tailMs = 0;
    let burnCompleted = false;

    const taskId = `incinerate:${id}`;
    const unregister = frameScheduler.registerTask(taskId, 'render', (_now, rawDt) => {
      const dt = Math.min(rawDt, 0.05);
      elapsedMs += dt * 1000;

      ctx.clearRect(0, 0, totalW, totalH);

      const burnElapsed = elapsedMs - IGNITE_MS;
      const rawP = Math.max(0, Math.min(1, burnElapsed / BURN_MS));
      // Gentle ease-in-out sweep so ignition feels snappy and finish clears cleanly
      const p = rawP < 0.08 ? rawP * rawP * 12.5 : rawP;

      if (burnElapsed >= 0 && !burnCompleted) {
        // Pure-GPU solid #000000 eraser curtain scaled strictly Left-to-Right (zero-paint compositing)
        curtainEl.style.transform = `scaleX(${p})`;

        const burnX = PAD_LEFT + p * cardW;
        const t = elapsedMs * 0.015;

        // Batched jagged flame tongues in strictly 2 paths
        const segs = 12;
        const segH = cardH / segs;

        // Path 1: Vivid orange-red outer flame wall
        ctx.fillStyle = '#FF453A';
        ctx.beginPath();
        ctx.moveTo(burnX - 10, PAD_TOP);
        for (let s = 0; s <= segs; s++) {
          const sy = PAD_TOP + s * segH;
          const lick = Math.sin(s * 2.4 + t * 3.2) * 8 + Math.cos(s * 4.3 - t * 2.5) * 4;
          ctx.lineTo(burnX + 7 + Math.abs(lick) * 0.9, sy);
        }
        for (let s = segs; s >= 0; s--) {
          const sy = PAD_TOP + s * segH;
          const tail = Math.sin(s * 2.1 - t * 3.8) * 9 + Math.cos(s * 3.7 + t * 2.9) * 5;
          ctx.lineTo(burnX - 14 - Math.abs(tail), sy);
        }
        ctx.closePath();
        ctx.fill();

        // Path 2: Bright amber-gold inner flame core
        ctx.fillStyle = '#FFAE22';
        ctx.beginPath();
        ctx.moveTo(burnX - 4, PAD_TOP + 2);
        for (let s = 0; s <= segs; s++) {
          const sy = PAD_TOP + s * segH;
          const lick = Math.sin(s * 2.9 + t * 3.9) * 4.5 + Math.cos(s * 4.8 - t * 3.2) * 2.8;
          ctx.lineTo(burnX + 3 + lick, sy);
        }
        for (let s = segs; s >= 0; s--) {
          const sy = PAD_TOP + s * segH;
          const tail = Math.sin(s * 2.6 - t * 4.2) * 5.2;
          ctx.lineTo(burnX - 6 - Math.abs(tail * 0.65), sy);
        }
        ctx.closePath();
        ctx.fill();

        // Spawn embers, ash flakes, and rising smoke plumes (adaptive thermal scaled)
        if (Math.random() < 0.72 * pScale) {
          const sy = PAD_TOP + Math.random() * cardH;
          spawn(
            0,
            burnX + (Math.random() - 0.3) * 8,
            sy,
            24 + Math.random() * 88,
            -38 - Math.random() * 92,
            2.2 + Math.random() * 2.8,
            0.35 + Math.random() * 0.42,
            EMBER_COLORS[(Math.random() * EMBER_COLORS.length) | 0]
          );
        }

        if (Math.random() < 0.45 * pScale) {
          const sy = PAD_TOP + Math.random() * cardH;
          spawn(
            1,
            burnX - 2 - Math.random() * 8,
            sy,
            -26 - Math.random() * 44,
            -12 + Math.random() * 42,
            3 + Math.random() * 4.5,
            0.55 + Math.random() * 0.45,
            ASH_COLORS[(Math.random() * ASH_COLORS.length) | 0]
          );
        }

        if (Math.random() < 0.42 * pScale) {
          const sy = PAD_TOP + Math.random() * cardH * 0.65;
          spawn(
            2,
            burnX - 6 + (Math.random() - 0.5) * 14,
            sy,
            -8 + (Math.random() - 0.5) * 24,
            -28 - Math.random() * 34,
            11 + Math.random() * 12,
            0.68 + Math.random() * 0.48,
            'rgba(165, 170, 180, 0.24)'
          );
        }

        if (rawP >= 1) {
          burnCompleted = true;
          curtainEl.style.transform = 'scaleX(1)';
          bodyEl.style.opacity = '0';
          doneRef.current();
        }
      }

      // Update & draw all pooled particles via pre-rendered 32x32 sprites (zero gradients per frame)
      let aliveCount = 0;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const pt = pool[i];
        if (!pt.active) continue;
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          pt.active = false;
          continue;
        }
        aliveCount += 1;
        const frac = pt.life / pt.maxLife;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;

        if (pt.kind === 2) {
          // Rising soft smoke plume sprite
          pt.vx += (Math.random() - 0.5) * 12 * dt;
          const drawSize = pt.size * 2 * (1 + frac * 1.15);
          const half = drawSize * 0.5;
          ctx.globalAlpha = (1 - frac) * 0.32;
          ctx.drawImage(smokeSprite, pt.x - half, pt.y - half, drawSize, drawSize);
        } else if (pt.kind === 1) {
          // Tumbling flaky ash piece
          pt.vy += 40 * dt;
          pt.rot += pt.vRot * dt;
          ctx.globalAlpha = (1 - frac) * 0.9;
          ctx.fillStyle = pt.color;
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot);
          ctx.fillRect(-pt.size * 0.55, -pt.size * 0.32, pt.size * 1.1, pt.size * 0.64);
          ctx.restore();
        } else {
          // Glowing ember spark sprite
          pt.vy -= 22 * dt;
          const drawSize = pt.size * 3.4 * (1 - frac * 0.45);
          const half = drawSize * 0.5;
          ctx.globalAlpha = (1 - frac) * (0.78 + 0.22 * Math.sin(elapsedMs * 0.04 + i));
          ctx.drawImage(emberSprite, pt.x - half, pt.y - half, drawSize, drawSize);
        }
      }
      ctx.globalAlpha = 1;

      if (burnCompleted) {
        tailMs += dt * 1000;
        if (aliveCount === 0 || tailMs > 420) {
          finished = true;
          unregister();
        }
      }
    });

    return () => {
      if (!finished) unregister();
      canvas.width = 0;
      canvas.height = 0;
      smokeSprite.width = 0;
      smokeSprite.height = 0;
      emberSprite.width = 0;
      emberSprite.height = 0;
      perfMonitor.setActiveContext(prevContext, prevContextLabel);
    };
  }, [id, cardRef, cardBodyRef, curtainRef, trashMouthOffset]);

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
