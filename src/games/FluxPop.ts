import type { GameConfig, GameHudSnapshot, TweakableMiniGameEngine } from '../types/app';
import { soundService } from '../services/soundService';
import { frameScheduler } from '../services/frameScheduler';
import { perfMonitor } from '../services/perfMonitor';
import { clampDt, computeFluxChainScore } from './math';

interface FluxOrb {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  colorIndex: number;
  scale: number;
  wobble: number;
  pulsePhase: number;
  popping: boolean;
  popProgress: number;
}

interface Ripple {
  active: boolean;
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  color: string;
}

const MAX_RIPPLES = 32;
const ROUND_DURATION = 18;
const ORB_COLORS = ['#FF375F', '#0A84FF', '#30D158', '#FFD60A'];

/**
 * FluxPop (نبض حباب)
 * Hyper-tactile interactive speed-puzzle / elastic bubble toy.
 * Tap OR swipe across matching glowing bubbles to build musical combo chains before the ring empties.
 * Built natively on real clamped delta-time (60Hz/90Hz/120Hz+).
 */
export class FluxPopEngine implements TweakableMiniGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bgCache: HTMLCanvasElement;
  private bgCtx: CanvasRenderingContext2D | null;
  private config: GameConfig;
  private onHud: (hud: GameHudSnapshot) => void;
  private taskId: string;
  private unregisterTask: (() => void) | null = null;
  private abortController = new AbortController();

  private width = 390;
  private height = 560;
  private dpr = 1;
  private paused = false;
  private destroyed = false;
  private bgDirty = true;

  private status: 'playing' | 'gameover' = 'playing';
  private score = 0;
  private best = 0;
  private combo = 1;
  private level = 1;
  private timeLeft = ROUND_DURATION;
  private maxTime = ROUND_DURATION;
  private targetColorIndex = 0;
  private nextOrbId = 1;
  private orbs: FluxOrb[] = [];
  private ripples: Ripple[] = [];
  private rippleCursor = 0;
  private pointerDown = false;
  private poppedInTarget = 0;
  private wrongFlash = 0;
  private lastHudSig = '';
  private elapsed = 0;

  constructor(
    canvas: HTMLCanvasElement,
    config: GameConfig,
    initialBest: number,
    onHud: (hud: GameHudSnapshot) => void,
    instanceKey = `flux-${Math.random().toString(36).slice(2, 8)}`
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Could not initialize 2D context');
    this.ctx = context;

    this.bgCache = document.createElement('canvas');
    this.bgCtx = this.bgCache.getContext('2d', { alpha: false });

    this.config = config;
    this.best = initialBest;
    this.onHud = onHud;
    this.taskId = `engine:${instanceKey}`;

    for (let i = 0; i < MAX_RIPPLES; i++) {
      this.ripples.push({ active: false, x: 0, y: 0, r: 8, maxR: 50, life: 0, color: '#FFFFFF' });
    }

    this.resetWorld();
  }

  private getPaletteColors(): string[] {
    const p = this.config.palette;
    return [p.primary || ORB_COLORS[0], '#0A84FF', '#30D158', p.accent || ORB_COLORS[3]];
  }

  private rebuildBgCache(): void {
    if (!this.bgCtx) return;
    this.bgCache.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.bgCache.height = Math.max(1, Math.floor(this.height * this.dpr));
    const ctx = this.bgCtx;
    const pal = this.config.palette;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const grad = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.46,
      24,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.72
    );
    grad.addColorStop(0, pal.bg);
    grad.addColorStop(1, pal.surface);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle concentric sonar rings for visual depth
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    const maxRad = Math.min(this.width, this.height) * 0.44;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(this.width * 0.5, this.height * 0.54, (maxRad * i) / 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    this.bgDirty = false;
  }

  private spawnOrb(colorIndex?: number): FluxOrb {
    const objScale = Math.max(0.75, Math.min(1.4, this.config.objectScale ?? 1));
    const r = (24 + Math.random() * 11) * objScale;
    const pad = r + 14;
    const x = pad + Math.random() * Math.max(40, this.width - pad * 2);
    const y = 112 + r + Math.random() * Math.max(40, this.height - 170 - r * 2);
    const spd = (36 + Math.random() * 44) * this.config.speed;
    const a = Math.random() * Math.PI * 2;
    const count = this.getColorCount();
    return {
      id: this.nextOrbId++,
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      r,
      colorIndex: colorIndex ?? Math.floor(Math.random() * count),
      scale: 0.25,
      wobble: 0,
      pulsePhase: Math.random() * Math.PI * 2,
      popping: false,
      popProgress: 0,
    };
  }

  private getColorCount(): number {
    return this.level >= 4 ? 4 : 3;
  }

  private ensureTargetOrbs(): void {
    const active = this.orbs.filter((o) => !o.popping);
    const matching = active.filter((o) => o.colorIndex === this.targetColorIndex);
    if (matching.length === 0) {
      if (active.length > 0) {
        this.targetColorIndex = active[0].colorIndex;
      } else {
        this.orbs.push(this.spawnOrb(this.targetColorIndex));
      }
    }
  }

  private pickNextTarget(): void {
    const count = this.getColorCount();
    let next = (this.targetColorIndex + 1 + Math.floor(Math.random() * (count - 1))) % count;
    const available = new Set(this.orbs.filter((o) => !o.popping).map((o) => o.colorIndex));
    if (available.size > 0 && !available.has(next)) {
      next = Array.from(available)[0];
    }
    this.targetColorIndex = next;
    this.poppedInTarget = 0;
  }

  private resetWorld(): void {
    this.status = 'playing';
    this.score = 0;
    this.combo = 1;
    this.level = 1;
    this.maxTime = this.config.extraGrace ? ROUND_DURATION + 4 : ROUND_DURATION;
    this.timeLeft = this.maxTime;
    this.targetColorIndex = 0;
    this.poppedInTarget = 0;
    this.wrongFlash = 0;
    this.pointerDown = false;
    this.elapsed = 0;

    for (let i = 0; i < MAX_RIPPLES; i++) {
      this.ripples[i].active = false;
    }

    this.orbs = [];
    const total = 11;
    for (let i = 0; i < total; i++) {
      // Guarantee plenty of initial target bubbles for instant gratification
      const forcedColor = i < 4 ? this.targetColorIndex : undefined;
      this.orbs.push(this.spawnOrb(forcedColor));
    }

    this.bgDirty = true;
    this.emitHud(true);
  }

  private spawnRipple(x: number, y: number, color: string, maxR: number): void {
    const slot = this.ripples[this.rippleCursor];
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.r = 10;
    slot.maxR = maxR;
    slot.life = 0;
    slot.color = color;
  }

  private emitHud(force = false): void {
    const sig = `${this.score}|${this.best}|${this.combo}|${this.level}|${this.status}`;
    if (!force && sig === this.lastHudSig) return;
    this.lastHudSig = sig;
    this.onHud({
      score: this.score,
      best: this.best,
      combo: this.combo,
      level: this.level,
      status: this.status,
    });
  }

  private tryHitAt(x: number, y: number, isDrag: boolean): void {
    if (this.status === 'gameover') return;
    const colors = this.getPaletteColors();

    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const orb = this.orbs[i];
      if (orb.popping) continue;
      const dx = x - orb.x;
      const dy = y - orb.y;
      const hitR = orb.r + (isDrag ? 10 : 8);
      if (dx * dx + dy * dy <= hitR * hitR) {
        if (orb.colorIndex === this.targetColorIndex) {
          // Pop target orb!
          orb.popping = true;
          orb.popProgress = 0;
          const pts = computeFluxChainScore(this.combo, this.config.doublePoints);
          this.score += pts;
          if (this.score > this.best) this.best = this.score;
          this.combo = Math.min(8, this.combo + (this.config.fastCombo ? 2 : 1));
          this.timeLeft = Math.min(this.maxTime, this.timeLeft + 1.15);
          this.poppedInTarget += 1;

          const newLevel = 1 + Math.floor(this.score / 22);
          if (newLevel > this.level) {
            this.level = newLevel;
          }

          const col = colors[orb.colorIndex % colors.length];
          this.spawnRipple(orb.x, orb.y, col, orb.r * 2.5);

          // Radial elastic shockwave pushes nearby orbs away for juicy toy feel
          for (let j = 0; j < this.orbs.length; j++) {
            const other = this.orbs[j];
            if (other === orb || other.popping) continue;
            const ox = other.x - orb.x;
            const oy = other.y - orb.y;
            const d = Math.hypot(ox, oy) || 1;
            if (d < 150) {
              const force = (1 - d / 150) * 180;
              other.vx += (ox / d) * force;
              other.vy += (oy / d) * force;
              other.wobble = Math.min(1, other.wobble + 0.5);
            }
          }

          soundService.playPentatonic(this.combo - 1);

          // Rotate target color every 3 pops or when none left
          const remainingMatch = this.orbs.filter(
            (o) => !o.popping && o.colorIndex === this.targetColorIndex
          ).length;
          if (this.poppedInTarget >= 3 || remainingMatch === 0) {
            this.pickNextTarget();
          }

          this.emitHud();
        } else if (!isDrag) {
          // Gentle wrong tap feedback (drag only pops matching hues so swipes feel forgiving!)
          orb.wobble = 1;
          this.combo = 1;
          this.wrongFlash = 0.25;
          this.timeLeft = Math.max(0.2, this.timeLeft - 1.4);
          this.spawnRipple(orb.x, orb.y, '#FF453A', orb.r * 1.7);
          soundService.playTap();
          this.emitHud();
        }
        return;
      }
    }
  }

  private onFrame = (_now: number, rawDt: number): void => {
    if (this.destroyed || this.paused) return;
    this.stepPhysics(clampDt(rawDt));
    this.render();
  };

  public start(): void {
    if (this.destroyed) return;
    if (this.bgDirty) this.rebuildBgCache();
    this.render();
    if (!this.paused && !this.unregisterTask) {
      this.unregisterTask = frameScheduler.registerTask(this.taskId, 'simulation', this.onFrame);
    }
  }

  public restart(): void {
    this.resetWorld();
    this.rebuildBgCache();
    this.render();
    soundService.playTap();
  }

  public pause(): void {
    this.paused = true;
    this.pointerDown = false;
    if (this.unregisterTask) {
      this.unregisterTask();
      this.unregisterTask = null;
    }
  }

  public resume(): void {
    if (!this.paused || this.destroyed) return;
    this.paused = false;
    if (!this.unregisterTask) {
      this.unregisterTask = frameScheduler.registerTask(this.taskId, 'simulation', this.onFrame);
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.pause();
    this.abortController.abort();
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.bgCache.width = 0;
    this.bgCache.height = 0;
  }

  public updateConfig(config: GameConfig): void {
    const prevScale = Math.max(0.75, Math.min(1.4, this.config.objectScale ?? 1));
    const nextScale = Math.max(0.75, Math.min(1.4, config.objectScale ?? 1));
    if (Math.abs(nextScale - prevScale) > 0.01) {
      const ratio = nextScale / prevScale;
      for (let i = 0; i < this.orbs.length; i++) {
        this.orbs[i].r = Math.max(16, Math.min(48, this.orbs[i].r * ratio));
      }
    }
    if (config.soundMood) soundService.setMood(config.soundMood);
    this.config = config;
    this.bgDirty = true;
    this.rebuildBgCache();
    if (this.paused) this.render();
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(240, width);
    this.height = Math.max(280, height);
    this.dpr = Math.min(window.devicePixelRatio || 1, perfMonitor.getDprCap());
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.bgDirty = true;
    this.rebuildBgCache();
    if (this.paused) this.render();
  }

  public triggerPrimaryDown(x: number, y: number): void {
    this.pointerDown = true;
    this.tryHitAt(x, y, false);
  }

  public triggerPrimaryMove(x: number, y: number): void {
    if (!this.pointerDown) return;
    this.tryHitAt(x, y, true);
  }

  public triggerPrimaryUp(): void {
    this.pointerDown = false;
  }

  private stepPhysics(dt: number): void {
    this.elapsed += dt;
    if (this.wrongFlash > 0) this.wrongFlash = Math.max(0, this.wrongFlash - dt);

    // Ripples
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const rp = this.ripples[i];
      if (!rp.active) continue;
      rp.life += dt;
      if (rp.life >= 0.42) {
        rp.active = false;
        continue;
      }
      const p = rp.life / 0.42;
      rp.r = 10 + (rp.maxR - 10) * (1 - Math.pow(1 - p, 2));
    }

    if (this.status === 'gameover') return;

    // Timer drain scales gently with difficulty
    const drain = (0.95 + Math.min(0.65, (this.level - 1) * 0.08)) * (0.75 + this.config.difficulty * 0.25);
    this.timeLeft -= dt * drain;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.status = 'gameover';
      soundService.playGameOver();
      this.emitHud(true);
      return;
    }

    const topBound = 108;
    const bottomBound = this.height - 56;
    const sidePad = 10;

    // Integrate orbs with real delta-time
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      if (o.popping) {
        o.popProgress += dt * 7.5;
        if (o.popProgress >= 1) {
          this.orbs.splice(i, 1);
        }
        continue;
      }

      o.scale += (1 - o.scale) * (1 - Math.exp(-14 * dt));
      if (o.wobble > 0) o.wobble = Math.max(0, o.wobble - dt * 4);

      // Soft damping keeps shockwave energy feeling bouncy without exploding
      const damp = Math.exp(-0.45 * dt);
      o.vx *= damp;
      o.vy *= damp;

      // Minimum drift speed so orbs never go completely dead
      const spd = Math.hypot(o.vx, o.vy);
      const minSpd = 24 * this.config.speed;
      if (spd < minSpd && spd > 0.01) {
        o.vx = (o.vx / spd) * minSpd;
        o.vy = (o.vy / spd) * minSpd;
      }

      o.x += o.vx * dt;
      o.y += o.vy * dt;

      if (o.x - o.r < sidePad) {
        o.x = sidePad + o.r;
        o.vx = Math.abs(o.vx);
      } else if (o.x + o.r > this.width - sidePad) {
        o.x = this.width - sidePad - o.r;
        o.vx = -Math.abs(o.vx);
      }
      if (o.y - o.r < topBound) {
        o.y = topBound + o.r;
        o.vy = Math.abs(o.vy);
      } else if (o.y + o.r > bottomBound) {
        o.y = bottomBound - o.r;
        o.vy = -Math.abs(o.vy);
      }
    }

    // Soft elastic pairwise collisions
    for (let i = 0; i < this.orbs.length; i++) {
      const a = this.orbs[i];
      if (a.popping) continue;
      for (let j = i + 1; j < this.orbs.length; j++) {
        const b = this.orbs[j];
        if (b.popping) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.r + b.r + 3;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist && distSq > 0.001) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const relVn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (relVn < 0) {
            const impulse = -relVn * 0.85;
            a.vx -= nx * impulse;
            a.vy -= ny * impulse;
            b.vx += nx * impulse;
            b.vy += ny * impulse;
          }
        }
      }
    }

    // Keep board richly populated
    while (this.orbs.length < 11) {
      this.orbs.push(this.spawnOrb());
    }
    this.ensureTargetOrbs();
  }

  private render(): void {
    const t0 = perfMonitor.isEnabled() ? performance.now() : 0;
    const ctx = this.ctx;
    const colors = this.getPaletteColors();
    const targetColor = colors[this.targetColorIndex % colors.length];
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    ctx.drawImage(this.bgCache, 0, 0, this.width, this.height);

    // Subtle red pulse on wrong tap
    if (this.wrongFlash > 0) {
      ctx.fillStyle = `rgba(255, 55, 95, ${(this.wrongFlash * 0.55).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Top target beacon + slim timer bar
    const cx = this.width * 0.5;
    const beaconY = 72;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.arc(cx, beaconY, 21, 0, Math.PI * 2);
    ctx.fill();

    // Radial countdown ring around target beacon
    const frac = Math.max(0, Math.min(1, this.timeLeft / this.maxTime));
    ctx.strokeStyle = frac < 0.28 ? '#FF375F' : targetColor;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, beaconY, 22, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = targetColor;
    ctx.beginPath();
    ctx.arc(cx, beaconY, 13 + Math.sin(this.elapsed * 6) * 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.arc(cx - 4, beaconY - 4, 4, 0, Math.PI * 2);
    ctx.fill();

    // Ripples
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const rp = this.ripples[i];
      if (!rp.active) continue;
      const p = rp.life / 0.42;
      ctx.globalAlpha = (1 - p) * 0.65;
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 2.5 * (1 - p * 0.5);
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Elastic Glass Orbs
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      const col = colors[o.colorIndex % colors.length];
      const isTarget = o.colorIndex === this.targetColorIndex;
      const popScale = o.popping ? 1 + o.popProgress * 0.55 : o.scale;
      const wobble = o.wobble > 0 ? Math.sin(this.elapsed * 45) * 0.08 * o.wobble : 0;
      const r = o.r * popScale * (1 + wobble);
      const alpha = o.popping ? Math.max(0, 1 - o.popProgress) : isTarget ? 1 : 0.72;

      ctx.globalAlpha = alpha;

      // Pulsing ring halo on target orbs for instant one-glance clarity
      if (isTarget && !o.popping) {
        const pulse = 5 + Math.sin(this.elapsed * 6 + o.pulsePhase) * 2.5;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.arc(o.x, o.y, r + pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = alpha;
      }

      // Main orb body
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(o.x, o.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Tactile glass highlight
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.beginPath();
      ctx.ellipse(o.x - r * 0.28, o.y - r * 0.3, r * 0.32, r * 0.18, -0.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(o.x, o.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (perfMonitor.isEnabled()) {
      perfMonitor.recordCanvasDraw('flux-pop', performance.now() - t0);
    }
  }
}
