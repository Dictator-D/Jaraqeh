import type { GameConfig, GameHudSnapshot, TweakableMiniGameEngine } from '../types/app';
import { soundService } from '../services/soundService';
import { frameScheduler } from '../services/frameScheduler';
import { perfMonitor } from '../services/perfMonitor';
import { clampDt, computeDriftCombo } from './math';

interface TrackPoint {
  x: number;
  y: number;
  w: number;
  treeLeft: boolean;
  treeRight: boolean;
  treeScale: number;
  banner: boolean;
}

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  kind: 0 | 1; // 0 = smoke, 1 = gravel
}

interface PooledSkid {
  active: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

const FIXED_STEP = 1 / 60;
const MAX_CATCHUP = 4;
const MAX_PARTICLES = 64;
const MAX_SKIDS = 128;

export class AsphaltApexEngine implements TweakableMiniGameEngine {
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
  private accumulator = 0;

  private status: 'playing' | 'gameover' = 'playing';
  private score = 0;
  private best = 0;
  private combo = 1;
  private callout = '';
  private calloutTimer = 0;

  private carX = 0;
  private prevCarX = 0;
  private carY = 0;
  private carVx = 0;
  private carAngle = 0;
  private prevCarAngle = 0;
  private targetAngle = 0;
  private isDrifting = false;
  private driftDir = 1;
  private driftDuration = 0;
  private roadScroll = 0;
  private roadCenterSeed = 0;
  private track: TrackPoint[] = [];

  // Zero-GC pre-allocated pools
  private particles: PooledParticle[] = [];
  private particleCursor = 0;
  private skids: PooledSkid[] = [];
  private skidCursor = 0;

  private hasPrevRear = false;
  private prevRearLx = 0;
  private prevRearLy = 0;
  private prevRearRx = 0;
  private prevRearRy = 0;

  private offTrackGrace = 0;
  private shakeTrauma = 0;
  private elapsed = 0;
  private distanceAccum = 0;
  private whooshCooldown = 0;
  private lastHudSig = '';
  private bgDirty = true;

  constructor(
    canvas: HTMLCanvasElement,
    config: GameConfig,
    initialBest: number,
    onHud: (hud: GameHudSnapshot) => void,
    instanceKey = `asphalt-${Math.random().toString(36).slice(2, 8)}`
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

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, r: 0, life: 0, maxLife: 1, kind: 0 });
    }
    for (let i = 0; i < MAX_SKIDS; i++) {
      this.skids.push({ active: false, x1: 0, y1: 0, x2: 0, y2: 0, alpha: 0 });
    }

    this.resetWorld();
  }

  private resetWorld(): void {
    this.status = 'playing';
    this.score = 0;
    this.combo = 1;
    this.callout = '';
    this.calloutTimer = 0;
    this.roadScroll = 0;
    this.roadCenterSeed = 0;
    this.driftDuration = 0;
    this.driftDir = 1;
    this.isDrifting = false;
    this.offTrackGrace = 0;
    this.shakeTrauma = 0;
    this.elapsed = 0;
    this.distanceAccum = 0;
    this.accumulator = 0;
    this.hasPrevRear = false;

    for (let i = 0; i < MAX_PARTICLES; i++) this.particles[i].active = false;
    for (let i = 0; i < MAX_SKIDS; i++) this.skids[i].active = false;
    this.particleCursor = 0;
    this.skidCursor = 0;
    this.track.length = 0;

    const roadW = this.getRoadWidth();
    const startCenter = this.width * 0.5;
    for (let i = 0; i < 42; i++) {
      const curveRamp = Math.max(0, (i - 12) / 14);
      const curveOffset = Math.sin(curveRamp * 1.35) * Math.min(48, this.width * 0.12) * Math.min(1, curveRamp);
      this.track.push({
        x: startCenter + curveOffset,
        y: this.height + 60 - i * 24,
        w: roadW,
        treeLeft: i % 5 === 0,
        treeRight: i % 6 === 2,
        treeScale: 0.8 + ((i * 37) % 10) * 0.04,
        banner: i > 6 && i % 14 === 0,
      });
    }
    this.roadCenterSeed = 1.4;

    this.carX = startCenter;
    this.prevCarX = startCenter;
    this.carY = this.height * 0.68;
    this.carVx = 0;
    this.carAngle = 0;
    this.prevCarAngle = 0;
    this.targetAngle = 0;
    this.emitHud(true);
  }

  private getRoadWidth(): number {
    const base = Math.max(122, Math.min(168, this.width * 0.42));
    const shrink = (this.config.difficulty - 1) * 26;
    return Math.max(106, base - shrink);
  }

  private rebuildBgCache(): void {
    if (!this.bgCtx) return;
    const pw = Math.max(1, Math.floor(this.width * this.dpr));
    const ph = Math.max(1, Math.floor(this.height * this.dpr));
    this.bgCache.width = pw;
    this.bgCache.height = ph;
    const ctx = this.bgCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = this.config.palette.bg;
    ctx.fillRect(0, 0, this.width, this.height);
    this.bgDirty = false;
  }

  private spawnParticle(x: number, y: number, vx: number, vy: number, r: number, maxLife: number, kind: 0 | 1): void {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.r = r;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.kind = kind;
  }

  private spawnSkid(x1: number, y1: number, x2: number, y2: number, alpha: number): void {
    const slot = this.skids[this.skidCursor];
    this.skidCursor = (this.skidCursor + 1) % MAX_SKIDS;
    slot.active = true;
    slot.x1 = x1;
    slot.y1 = y1;
    slot.x2 = x2;
    slot.y2 = y2;
    slot.alpha = alpha;
  }

  private nextTrackPoint(prevY: number, reuse?: TrackPoint): TrackPoint {
    this.roadCenterSeed += 0.145 * (0.85 + this.config.difficulty * 0.15);
    const wave =
      Math.sin(this.roadCenterSeed * 0.92) * 0.24 +
      Math.sin(this.roadCenterSeed * 0.37) * 0.12;
    const roadW = this.getRoadWidth();
    const margin = roadW * 0.5 + 34;
    const amp = Math.max(24, this.width * 0.5 - margin);
    const rampIn = Math.min(1, Math.max(0.18, (this.elapsed - 0.6) / 3.5));
    const cx = this.width * 0.5 + wave * amp * 1.45 * rampIn;
    const idx = Math.floor(this.roadScroll / 24) + this.track.length;

    const pt = reuse ?? { x: 0, y: 0, w: 0, treeLeft: false, treeRight: false, treeScale: 1, banner: false };
    pt.x = Math.max(margin, Math.min(this.width - margin, cx));
    pt.y = prevY - 24;
    pt.w = roadW;
    pt.treeLeft = idx % 5 === 0 || idx % 13 === 0;
    pt.treeRight = idx % 6 === 2 || idx % 11 === 0;
    pt.treeScale = 0.75 + Math.random() * 0.48;
    pt.banner = idx % 18 === 0;
    return pt;
  }

  private onFrame = (_now: number, rawDt: number): void => {
    if (this.destroyed || this.paused) return;
    const clamped = clampDt(rawDt);
    this.accumulator += clamped;

    let steps = 0;
    while (this.accumulator >= FIXED_STEP && steps < MAX_CATCHUP) {
      this.stepPhysics(FIXED_STEP);
      this.accumulator -= FIXED_STEP;
      steps += 1;
    }
    if (steps === MAX_CATCHUP) this.accumulator = 0;

    const alpha = Math.min(1, Math.max(0, this.accumulator / FIXED_STEP));
    this.render(alpha);
  };

  public start(): void {
    if (this.destroyed) return;
    if (this.bgDirty) this.rebuildBgCache();
    this.render(1);
    if (!this.paused && !this.unregisterTask) {
      this.unregisterTask = frameScheduler.registerTask(this.taskId, 'simulation', this.onFrame);
    }
  }

  public restart(): void {
    this.resetWorld();
    this.render(1);
    soundService.playTick();
  }

  public pause(): void {
    this.paused = true;
    if (this.unregisterTask) {
      this.unregisterTask();
      this.unregisterTask = null;
    }
  }

  public resume(): void {
    if (!this.paused || this.destroyed) return;
    this.paused = false;
    this.accumulator = 0;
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
    this.config = config;
    const newW = this.getRoadWidth();
    for (let i = 0; i < this.track.length; i++) {
      this.track[i].w = newW;
    }
    this.bgDirty = true;
    this.rebuildBgCache();
    if (this.paused) this.render(1);
  }

  public resize(width: number, height: number): void {
    const prevW = this.width || width;
    this.width = Math.max(240, width);
    this.height = Math.max(280, height);
    this.dpr = Math.min(window.devicePixelRatio || 1, perfMonitor.getDprCap());
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    const scaleX = this.width / prevW;
    this.carX = this.carX ? this.carX * scaleX : this.width * 0.5;
    this.prevCarX = this.carX;
    this.carY = this.height * 0.68;
    const roadW = this.getRoadWidth();
    for (let i = 0; i < this.track.length; i++) {
      this.track[i].x *= scaleX;
      this.track[i].w = roadW;
    }
    this.bgDirty = true;
    this.rebuildBgCache();
    if (this.paused) this.render(1);
  }

  public triggerPrimaryDown(): void {
    if (this.status === 'gameover') return;
    if (!this.isDrifting) {
      const look = this.sampleRoadAt(this.carY - 78);
      if (look) {
        const diff = look.x - this.carX;
        this.driftDir = Math.abs(diff) > 10 ? (diff > 0 ? 1 : -1) : -this.driftDir;
      } else {
        this.driftDir *= -1;
      }
      this.isDrifting = true;
      soundService.playMechanicalClick(1.1);
    }
  }

  public triggerPrimaryUp(): void {
    this.isDrifting = false;
  }

  private sampleRoadAt(y: number): { x: number; w: number } | null {
    for (let i = 0; i < this.track.length - 1; i++) {
      const a = this.track[i];
      const b = this.track[i + 1];
      if ((a.y >= y && b.y <= y) || (a.y <= y && b.y >= y)) {
        const span = a.y - b.y || 1;
        const t = Math.max(0, Math.min(1, (a.y - y) / span));
        return {
          x: a.x + (b.x - a.x) * t,
          w: a.w + (b.w - a.w) * t,
        };
      }
    }
    const mid = this.track[Math.floor(this.track.length * 0.3)];
    return mid ? { x: mid.x, w: mid.w } : null;
  }

  private stepPhysics(dt: number): void {
    this.prevCarX = this.carX;
    this.prevCarAngle = this.carAngle;

    this.elapsed += dt;
    this.calloutTimer = Math.max(0, this.calloutTimer - dt);
    if (this.calloutTimer === 0 && this.callout) this.callout = '';
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.2);
    this.whooshCooldown = Math.max(0, this.whooshCooldown - dt);

    if (this.status === 'gameover') {
      this.updateParticles(dt);
      return;
    }

    const speedPx = (240 + Math.min(140, this.score * 2.1)) * this.config.speed;
    const dy = speedPx * dt;
    this.roadScroll += dy;
    this.distanceAccum += dy;

    for (let i = 0; i < this.track.length; i++) {
      this.track[i].y += dy;
    }

    for (let i = 0; i < MAX_SKIDS; i++) {
      const s = this.skids[i];
      if (!s.active) continue;
      s.y1 += dy;
      s.y2 += dy;
      s.alpha -= dt * 0.38;
      if (s.alpha <= 0.03 || s.y1 > this.height + 50) {
        s.active = false;
      }
    }

    // Recycle bottom track point into top (zero allocation)
    while (this.track.length > 1 && this.track[0].y > this.height + 80) {
      const recycled = this.track.shift()!;
      const top = this.track[this.track.length - 1];
      this.track.push(this.nextTrackPoint(top ? top.y : 0, recycled));
    }

    const steerForce = (340 + this.config.sensitivity * 140) * (0.85 + this.config.speed * 0.25);
    const roadAtCar = this.sampleRoadAt(this.carY);
    const distFromCenter = roadAtCar ? this.carX - roadAtCar.x : 0;
    const halfRoad = roadAtCar ? roadAtCar.w * 0.5 : 70;
    const nearApex = Math.abs(distFromCenter) > halfRoad * 0.52 && Math.abs(distFromCenter) < halfRoad * 0.96;

    if (this.isDrifting) {
      this.carVx += this.driftDir * steerForce * dt * 2.4;
      this.targetAngle = this.driftDir * 0.44;
      this.driftDuration += dt;
      this.combo = computeDriftCombo(this.driftDuration, nearApex, this.config.fastCombo);
      if (this.whooshCooldown <= 0 && Math.abs(this.carVx) > 60) {
        soundService.playDriftWhoosh();
        this.whooshCooldown = 0.24;
      }
    } else {
      this.carVx *= Math.pow(0.08, dt);
      this.targetAngle = (this.carVx / 260) * 0.24;
      this.driftDuration = Math.max(0, this.driftDuration - dt * 1.8);
      if (this.driftDuration < 0.2) this.combo = 1;
    }

    const maxVx = 245 * this.config.sensitivity;
    this.carVx = Math.max(-maxVx, Math.min(maxVx, this.carVx));
    this.carX += this.carVx * dt;
    this.carAngle += (this.targetAngle - this.carAngle) * Math.min(1, dt * 10);

    const cos = Math.cos(this.carAngle);
    const sin = Math.sin(this.carAngle);
    const rx = 10;
    const ry = 17;
    const rlX = this.carX - rx * cos - ry * sin;
    const rlY = this.carY - rx * sin + ry * cos;
    const rrX = this.carX + rx * cos - ry * sin;
    const rrY = this.carY + rx * sin + ry * cos;

    if ((this.isDrifting || Math.abs(this.carAngle) > 0.22) && this.hasPrevRear) {
      this.spawnSkid(this.prevRearLx, this.prevRearLy, rlX, rlY, 0.42);
      this.spawnSkid(this.prevRearRx, this.prevRearRy, rrX, rrY, 0.42);
      if (Math.random() < 0.65) {
        this.spawnParticle(
          rlX,
          rlY,
          (Math.random() - 0.5) * 32 - this.carVx * 0.12,
          speedPx * 0.25 + Math.random() * 20,
          4 + Math.random() * 4.5,
          0.45 + Math.random() * 0.2,
          0
        );
        this.spawnParticle(
          rrX,
          rrY,
          (Math.random() - 0.5) * 32 - this.carVx * 0.12,
          speedPx * 0.25 + Math.random() * 20,
          4 + Math.random() * 4.5,
          0.45 + Math.random() * 0.2,
          0
        );
      }
    }
    this.hasPrevRear = true;
    this.prevRearLx = rlX;
    this.prevRearLy = rlY;
    this.prevRearRx = rrX;
    this.prevRearRy = rrY;

    if (this.distanceAccum >= 95) {
      this.distanceAccum -= 95;
      const mult = (this.config.doublePoints ? 2 : 1) * this.combo;
      this.score += mult;
      if (this.score > this.best) this.best = this.score;
      if (nearApex && this.isDrifting && this.calloutTimer <= 0) {
        this.callout = `دریفت x${this.combo}`;
        this.calloutTimer = 0.7;
      }
    }

    const graceLimit = this.config.extraGrace ? 0.55 : 0.26;
    if (this.elapsed > 1.2 && Math.abs(distFromCenter) > halfRoad + 14) {
      this.offTrackGrace += dt;
      this.shakeTrauma = Math.min(0.65, this.shakeTrauma + dt * 2.5);
      if (Math.random() < 0.75) {
        this.spawnParticle(
          this.carX + (Math.random() - 0.5) * 18,
          this.carY + 14,
          (Math.random() - 0.5) * 90,
          speedPx * 0.35,
          3.5 + Math.random() * 3,
          0.38,
          1
        );
      }
      if (this.offTrackGrace >= graceLimit) {
        this.status = 'gameover';
        this.shakeTrauma = 0.9;
        soundService.playGameOver();
        this.emitHud(true);
        return;
      }
    } else {
      this.offTrackGrace = Math.max(0, this.offTrackGrace - dt * 1.4);
    }

    this.updateParticles(dt);
    this.emitHud(false);
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 0) p.r += dt * 14;
    }
  }

  private emitHud(force: boolean): void {
    const sig = `${this.score}|${this.best}|${this.combo}|${this.status}|${this.callout}`;
    if (!force && sig === this.lastHudSig) return;
    this.lastHudSig = sig;
    this.onHud({
      score: this.score,
      best: this.best,
      combo: this.combo,
      level: 1 + Math.floor(this.score / 25),
      status: this.status,
      callout: this.callout || undefined,
    });
  }

  private render(alpha: number): void {
    const tracking = perfMonitor.isEnabled();
    const t0 = tracking ? performance.now() : 0;

    const ctx = this.ctx;
    const pal = this.config.palette;

    if (this.bgDirty) this.rebuildBgCache();

    // Fast single-blit cached background (zero per-frame clear/gradient cost)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.bgCache, 0, 0);

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTrauma > 0.01) {
      const mag = this.shakeTrauma * this.shakeTrauma * 9;
      shakeX = (Math.random() - 0.5) * mag * 2;
      shakeY = (Math.random() - 0.5) * mag * 2;
    }
    ctx.setTransform(this.dpr, 0, 0, this.dpr, shakeX * this.dpr, shakeY * this.dpr);

    if (this.config.hueShift) {
      ctx.filter = `hue-rotate(${this.config.hueShift}deg)`;
    } else {
      ctx.filter = 'none';
    }

    // Batched terrain contour gravel flecks (single path, zero save/restore)
    ctx.fillStyle = pal.id === 'rally-midnight' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
    const step = 42;
    const offY = this.roadScroll % step;
    ctx.beginPath();
    for (let y = offY - step; y < this.height + step; y += step) {
      const rowHash = Math.floor((y - offY) / step) * 19;
      for (let x = 18; x < this.width; x += 56) {
        const jx = ((rowHash + x) % 17) - 8;
        ctx.moveTo(x + jx + 1.6, y);
        ctx.arc(x + jx, y, 1.6, 0, Math.PI * 2);
      }
    }
    ctx.fill();

    if (this.track.length >= 2) {
      // Road flat drop shadow
      this.fillRoadPolygon(ctx, 18, 'rgba(0,0,0,0.09)', 6);

      // Batched alternating racing kerbs (two fills instead of 80+!)
      const kerbW = 9;
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      for (let i = 0; i < this.track.length - 1; i++) {
        const a = this.track[i];
        const b = this.track[i + 1];
        if ((Math.floor((this.roadScroll - a.y) / 26) & 1) !== 0) continue;
        this.appendKerbPair(ctx, a, b, kerbW);
      }
      ctx.fill();

      ctx.fillStyle = pal.secondary;
      ctx.beginPath();
      for (let i = 0; i < this.track.length - 1; i++) {
        const a = this.track[i];
        const b = this.track[i + 1];
        if ((Math.floor((this.roadScroll - a.y) / 26) & 1) === 0) continue;
        this.appendKerbPair(ctx, a, b, kerbW);
      }
      ctx.fill();

      // Matte charcoal tarmac
      this.fillRoadPolygon(ctx, 0, pal.surface, 0);

      // Dashed centerline
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([14, 18]);
      ctx.lineDashOffset = this.roadScroll;
      ctx.beginPath();
      for (let i = 0; i < this.track.length; i++) {
        const p = this.track[i];
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Batched tire skid marks
      ctx.strokeStyle = 'rgba(12, 12, 15, 0.34)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < MAX_SKIDS; i++) {
        const s = this.skids[i];
        if (!s.active) continue;
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
      }
      ctx.stroke();

      // Batched trees (shadow pass, canopy pass, highlight pass)
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath();
      this.appendTrees(ctx, 4, 5, 1);
      ctx.fill();

      const dark = pal.id === 'rally-midnight';
      ctx.fillStyle = dark ? '#2F5241' : '#5E8C61';
      ctx.beginPath();
      this.appendTrees(ctx, 0, 0, 1);
      ctx.fill();

      ctx.fillStyle = dark ? '#3D6A54' : '#7BA87D';
      ctx.beginPath();
      this.appendTrees(ctx, -3, -3, 0.55);
      ctx.fill();

      // Track banners
      for (let i = 0; i < this.track.length; i++) {
        const p = this.track[i];
        if (!p.banner || p.y < -30 || p.y > this.height + 30) continue;
        const bx = p.x + p.w * 0.5 + 22;
        if (bx > this.width - 8) continue;
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.fillRect(bx + 2, p.y - 11, 6, 30);
        ctx.fillStyle = pal.primary;
        ctx.fillRect(bx, p.y - 14, 6, 15);
        ctx.fillStyle = pal.secondary;
        ctx.fillRect(bx, p.y + 1, 6, 15);
      }
    }

    // Batched particles (zero save/restore)
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active || p.kind !== 0) continue;
      ctx.globalAlpha = Math.max(0, (1 - p.life / p.maxLife) * 0.62);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#B48C64';
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active || p.kind !== 1) continue;
      ctx.globalAlpha = Math.max(0, (1 - p.life / p.maxLife) * 0.78);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Interpolated rally car draw
    const renderCarX = this.prevCarX + (this.carX - this.prevCarX) * alpha;
    const renderAngle = this.prevCarAngle + (this.carAngle - this.prevCarAngle) * alpha;
    this.drawRallyCar(ctx, renderCarX, this.carY, renderAngle, pal);

    // Callout pill
    if (this.callout && this.status === 'playing') {
      ctx.font = '700 14px Vazirmatn, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(24,24,27,0.86)';
      this.roundRect(ctx, renderCarX - 46, this.carY - 56, 92, 26, 13);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(this.callout, renderCarX, this.carY - 38);
    }

    ctx.filter = 'none';

    if (tracking) {
      perfMonitor.recordCanvasDraw('asphalt-apex', performance.now() - t0);
    }
  }

  private appendKerbPair(ctx: CanvasRenderingContext2D, a: TrackPoint, b: TrackPoint, kerbW: number): void {
    const ah = a.w * 0.5;
    const bh = b.w * 0.5;
    ctx.moveTo(a.x - ah - kerbW, a.y + 1);
    ctx.lineTo(a.x - ah + 2, a.y + 1);
    ctx.lineTo(b.x - bh + 2, b.y - 1);
    ctx.lineTo(b.x - bh - kerbW, b.y - 1);
    ctx.closePath();

    ctx.moveTo(a.x + ah - 2, a.y + 1);
    ctx.lineTo(a.x + ah + kerbW, a.y + 1);
    ctx.lineTo(b.x + bh + kerbW, b.y - 1);
    ctx.lineTo(b.x + bh - 2, b.y - 1);
    ctx.closePath();
  }

  private appendTrees(ctx: CanvasRenderingContext2D, ox: number, oy: number, rScale: number): void {
    for (let i = 0; i < this.track.length; i++) {
      const p = this.track[i];
      if (p.y < -40 || p.y > this.height + 40) continue;
      if (p.treeLeft) {
        const tx = p.x - p.w * 0.5 - 38 * p.treeScale + ox;
        const r = 13 * p.treeScale * rScale;
        if (tx >= -24 && tx <= this.width + 24) {
          ctx.moveTo(tx + r, p.y + oy);
          ctx.arc(tx, p.y + oy, r, 0, Math.PI * 2);
        }
      }
      if (p.treeRight) {
        const tx = p.x + p.w * 0.5 + 38 * p.treeScale + ox;
        const r = 12 * p.treeScale * rScale;
        if (tx >= -24 && tx <= this.width + 24) {
          ctx.moveTo(tx + r, p.y + oy);
          ctx.arc(tx, p.y + oy, r, 0, Math.PI * 2);
        }
      }
    }
  }

  private fillRoadPolygon(ctx: CanvasRenderingContext2D, extra: number, fill: string, offsetX: number): void {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < this.track.length; i++) {
      const p = this.track[i];
      if (i === 0) ctx.moveTo(p.x - p.w * 0.5 - extra + offsetX, p.y);
      else ctx.lineTo(p.x - p.w * 0.5 - extra + offsetX, p.y);
    }
    for (let i = this.track.length - 1; i >= 0; i--) {
      const p = this.track[i];
      ctx.lineTo(p.x + p.w * 0.5 + extra + offsetX, p.y);
    }
    ctx.closePath();
    ctx.fill();
  }

  private drawRallyCar(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, pal: GameConfig['palette']): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    this.roundRect(ctx, -11, -20, 28, 46, 8);
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    this.roundRect(ctx, -15, -16, 4.5, 11, 2);
    ctx.fill();
    this.roundRect(ctx, 11, -16, 4.5, 11, 2);
    ctx.fill();
    this.roundRect(ctx, -15, 8, 4.5, 11, 2);
    ctx.fill();
    this.roundRect(ctx, 11, 8, 4.5, 11, 2);
    ctx.fill();

    ctx.fillStyle = pal.id === 'rally-midnight' ? '#F8FAFC' : '#FFFFFF';
    this.roundRect(ctx, -13, -23, 26, 46, 8);
    ctx.fill();

    ctx.fillStyle = pal.primary;
    ctx.fillRect(-4.5, -23, 9, 46);

    ctx.fillStyle = '#1E293B';
    this.roundRect(ctx, -10.5, -10, 21, 13, 4);
    ctx.fill();
    this.roundRect(ctx, -9.5, 8, 19, 8, 3);
    ctx.fill();

    ctx.fillStyle = '#18181B';
    this.roundRect(ctx, -14, 17, 28, 4.5, 2);
    ctx.fill();

    ctx.fillStyle = this.isDrifting ? '#FF375F' : '#991B1B';
    ctx.fillRect(-10, 21.5, 6, 2.5);
    ctx.fillRect(4, 21.5, 6, 2.5);

    ctx.restore();
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
