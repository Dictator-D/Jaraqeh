import type { GameConfig, GameHudSnapshot, TweakableMiniGameEngine } from '../types/app';
import { soundService } from '../services/soundService';
import { frameScheduler } from '../services/frameScheduler';
import { perfMonitor } from '../services/perfMonitor';
import { clampDt, computeStackSlice } from './math';

interface StackBlock {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

interface PooledFallingPiece {
  active: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  color: string;
}

interface PooledRing {
  active: boolean;
  x: number;
  y: number;
  r: number;
  life: number;
  color: string;
}

const FIXED_STEP = 1 / 60;
const MAX_CATCHUP = 4;
const MAX_PARTICLES = 64;

export class StudioStackEngine implements TweakableMiniGameEngine {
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
  private bgDirty = true;

  private status: 'playing' | 'gameover' = 'playing';
  private score = 0;
  private best = 0;
  private combo = 0;
  private callout = '';
  private calloutTimer = 0;
  private calloutY = 0;

  private blocks: StackBlock[] = [];
  private falling: PooledFallingPiece[] = [];
  private fallingCursor = 0;
  private rings: PooledRing[] = [];
  private ringCursor = 0;

  private movingBlock: StackBlock = { x: 0, y: 0, w: 180, h: 28, color: '#2563EB' };
  private prevMovingX = 0;
  private moveDir = 1;
  private cameraY = 0;
  private prevCameraY = 0;
  private targetCameraY = 0;
  private blockHeight = 28;
  private lastHudSig = '';
  private paletteCycle = ['#2563EB', '#EF4444', '#F59E0B', '#059669', '#18181B'];

  constructor(
    canvas: HTMLCanvasElement,
    config: GameConfig,
    initialBest: number,
    onHud: (hud: GameHudSnapshot) => void,
    instanceKey = `stack-${Math.random().toString(36).slice(2, 8)}`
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
      this.falling.push({ active: false, x: 0, y: 0, w: 0, h: 0, vx: 0, vy: 0, rot: 0, vrot: 0, color: '#000' });
      this.rings.push({ active: false, x: 0, y: 0, r: 0, life: 0, color: '#000' });
    }

    this.syncPaletteCycle();
    this.resetWorld();
  }

  private syncPaletteCycle(): void {
    const p = this.config.palette;
    if (p.id === 'stack-matcha') {
      this.paletteCycle = ['#059669', '#1F362B', '#65A30D', '#D97706', '#0F766E'];
    } else {
      this.paletteCycle = [p.primary, p.secondary, p.accent, '#059669', p.surface];
    }
  }

  private rebuildBgCache(): void {
    if (!this.bgCtx) return;
    this.bgCache.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.bgCache.height = Math.max(1, Math.floor(this.height * this.dpr));
    const ctx = this.bgCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    ctx.fillStyle = this.config.palette.bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Pre-bake vertical drafting lines
    ctx.strokeStyle = 'rgba(0,0,0,0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < this.width; x += 34) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, this.height);
    }
    ctx.stroke();

    this.bgDirty = false;
  }

  private spawnFalling(x: number, y: number, w: number, h: number, vx: number, vy: number, vrot: number, color: string): void {
    const slot = this.falling[this.fallingCursor];
    this.fallingCursor = (this.fallingCursor + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.w = w;
    slot.h = h;
    slot.vx = vx;
    slot.vy = vy;
    slot.rot = 0;
    slot.vrot = vrot;
    slot.color = color;
  }

  private spawnRing(x: number, y: number, r: number, color: string): void {
    const slot = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.r = r;
    slot.life = 0;
    slot.color = color;
  }

  private resetWorld(): void {
    this.syncPaletteCycle();
    this.status = 'playing';
    this.score = 0;
    this.combo = 0;
    this.callout = '';
    this.calloutTimer = 0;
    this.cameraY = 0;
    this.prevCameraY = 0;
    this.targetCameraY = 0;
    this.accumulator = 0;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.falling[i].active = false;
      this.rings[i].active = false;
    }
    this.fallingCursor = 0;
    this.ringCursor = 0;

    const baseW = Math.min(200, Math.max(150, this.width * 0.52));
    const baseY = this.height * 0.72;
    this.blocks = [
      {
        x: (this.width - baseW) / 2,
        y: baseY,
        w: baseW,
        h: this.blockHeight,
        color: this.paletteCycle[this.paletteCycle.length - 1],
      },
    ];
    this.spawnNextBlock();
    this.bgDirty = true;
    this.emitHud(true);
  }

  private spawnNextBlock(): void {
    const top = this.blocks[this.blocks.length - 1];
    const color = this.paletteCycle[this.blocks.length % this.paletteCycle.length];
    const startLeft = this.blocks.length % 2 === 1;
    this.moveDir = startLeft ? 1 : -1;
    const startX = startLeft ? 20 : this.width - top.w - 20;
    this.movingBlock = {
      x: startX,
      y: top.y - this.blockHeight,
      w: top.w,
      h: this.blockHeight,
      color,
    };
    this.prevMovingX = startX;

    const desiredTopY = this.height * 0.44;
    if (this.movingBlock.y + this.targetCameraY < desiredTopY) {
      this.targetCameraY = desiredTopY - this.movingBlock.y;
    }
  }

  private onFrame = (_now: number, rawDt: number): void => {
    if (this.destroyed || this.paused) return;
    this.accumulator += clampDt(rawDt);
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
    this.rebuildBgCache();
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
    this.syncPaletteCycle();
    for (let i = 0; i < this.blocks.length; i++) {
      this.blocks[i].color = this.paletteCycle[i % this.paletteCycle.length];
    }
    this.movingBlock.color = this.paletteCycle[this.blocks.length % this.paletteCycle.length];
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
    const dx = (this.width - prevW) / 2;
    for (let i = 0; i < this.blocks.length; i++) {
      this.blocks[i].x += dx;
    }
    this.movingBlock.x += dx;
    this.prevMovingX += dx;
    this.bgDirty = true;
    this.rebuildBgCache();
    if (this.paused) this.render(1);
  }

  public triggerPrimaryDown(): void {
    if (this.status === 'gameover') return;
    const prev = this.blocks[this.blocks.length - 1];
    const tolerance = this.config.extraGrace ? 10 : 6;
    const res = computeStackSlice(
      prev.x,
      prev.w,
      this.movingBlock.x,
      this.movingBlock.w,
      tolerance,
      Math.min(215, this.width * 0.56),
      this.combo
    );

    if (res.isMissed) {
      this.spawnFalling(
        this.movingBlock.x,
        this.movingBlock.y,
        this.movingBlock.w,
        this.movingBlock.h,
        this.moveDir * 55,
        -30,
        this.moveDir * 2.2,
        this.movingBlock.color
      );
      this.status = 'gameover';
      soundService.playGameOver();
      this.emitHud(true);
      return;
    }

    this.blocks.push({
      x: res.newX,
      y: this.movingBlock.y,
      w: res.newWidth,
      h: this.blockHeight,
      color: this.movingBlock.color,
    });

    if (res.isPerfect) {
      this.combo += 1;
      const bonus = (this.config.doublePoints ? 2 : 1) + (this.config.fastCombo ? 1 : 0);
      this.score += bonus;
      this.callout = 'عالی!';
      this.calloutTimer = 0.85;
      this.calloutY = this.movingBlock.y + this.cameraY - 12;
      this.spawnRing(res.newX + res.newWidth / 2, this.movingBlock.y + this.blockHeight / 2, res.newWidth * 0.42, this.movingBlock.color);
      soundService.playPentatonic(this.combo);
    } else {
      this.combo = 0;
      this.score += this.config.doublePoints ? 2 : 1;
      soundService.playMechanicalClick(0.9);
      const dir = res.overhangX > res.newX ? 1 : -1;
      this.spawnFalling(
        res.overhangX,
        this.movingBlock.y,
        res.overhangWidth,
        this.blockHeight,
        dir * 75,
        -55,
        dir * 2.6,
        this.movingBlock.color
      );
    }

    if (this.score > this.best) this.best = this.score;
    this.spawnNextBlock();
    this.emitHud(true);
  }

  public triggerPrimaryUp(): void {
    // tap game
  }

  private stepPhysics(dt: number): void {
    this.prevCameraY = this.cameraY;
    this.prevMovingX = this.movingBlock.x;

    this.cameraY += (this.targetCameraY - this.cameraY) * Math.min(1, dt * 7);
    this.calloutTimer = Math.max(0, this.calloutTimer - dt);
    if (this.calloutTimer === 0 && this.callout) this.callout = '';

    if (this.status === 'playing') {
      const baseSpeed = 165 + Math.min(190, this.score * 4.8 * this.config.difficulty);
      const speed = baseSpeed * this.config.speed;
      this.movingBlock.x += this.moveDir * speed * dt;
      const minX = 18;
      const maxX = this.width - this.movingBlock.w - 18;
      if (this.movingBlock.x <= minX) {
        this.movingBlock.x = minX;
        this.moveDir = 1;
      } else if (this.movingBlock.x >= maxX) {
        this.movingBlock.x = maxX;
        this.moveDir = -1;
      }
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const f = this.falling[i];
      if (f.active) {
        f.vy += 680 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.rot += f.vrot * dt;
        if (f.y + this.cameraY > this.height + 160) f.active = false;
      }
      const r = this.rings[i];
      if (r.active) {
        r.life += dt;
        r.r += dt * 135;
        if (r.life >= 0.55) r.active = false;
      }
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
      level: 1 + Math.floor(this.score / 10),
      status: this.status,
      callout: this.callout || undefined,
    });
  }

  private render(alpha: number): void {
    const tracking = perfMonitor.isEnabled();
    const t0 = tracking ? performance.now() : 0;

    const ctx = this.ctx;
    const pal = this.config.palette;
    const camY = this.prevCameraY + (this.cameraY - this.prevCameraY) * alpha;
    const movX = this.prevMovingX + (this.movingBlock.x - this.prevMovingX) * alpha;

    if (this.bgDirty) this.rebuildBgCache();

    // Offscreen blit for paper background + vertical drafting lines
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.bgCache, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.filter = this.config.hueShift ? `hue-rotate(${this.config.hueShift}deg)` : 'none';

    // Batched scrolling horizontal grid lines
    const gridStep = 34;
    const offY = ((camY * 0.4) % gridStep + gridStep) % gridStep;
    ctx.strokeStyle = 'rgba(0,0,0,0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = offY - gridStep; y < this.height; y += gridStep) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(this.width, y + 0.5);
    }
    ctx.stroke();

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, camY * this.dpr);

    const base = this.blocks[0];
    if (base) {
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      this.roundRect(ctx, base.x - 16, base.y + base.h, base.w + 32, 16, 8);
      ctx.fill();
    }

    for (let i = 0; i < this.blocks.length; i++) {
      const b = this.blocks[i];
      if (b.y + camY > this.height + 60) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.09)';
      ctx.fillRect(b.x + 3, b.y + 4, b.w, b.h);
      ctx.fillStyle = b.color;
      this.roundRect(ctx, b.x, b.y, b.w, b.h - 1, 5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(b.x + 4, b.y + 2, b.w - 8, 3);
    }

    if (this.status === 'playing') {
      const m = this.movingBlock;
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(movX + 4, m.y + 6, m.w, m.h);
      ctx.fillStyle = m.color;
      this.roundRect(ctx, movX, m.y, m.w, m.h - 1, 5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(movX + 4, m.y + 2, m.w - 8, 3.5);
    }

    // Sliced tumbling overhangs
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const f = this.falling[i];
      if (!f.active) continue;
      ctx.save();
      ctx.translate(f.x + f.w / 2, f.y + f.h / 2);
      ctx.rotate(f.rot);
      ctx.fillStyle = f.color;
      this.roundRect(ctx, -f.w / 2, -f.h / 2, f.w, f.h, 4);
      ctx.fill();
      ctx.restore();
    }

    // Ink rings without save/restore
    ctx.lineWidth = 2.5;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      ctx.globalAlpha = Math.max(0, (1 - r.life / 0.55) * 0.72);
      ctx.strokeStyle = r.color;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r, r.r * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.callout && this.calloutTimer > 0) {
      ctx.globalAlpha = Math.min(1, this.calloutTimer * 1.8);
      ctx.font = '800 22px Vazirmatn, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = pal.ink;
      ctx.fillText(this.callout, this.width / 2, this.calloutY - (0.85 - this.calloutTimer) * 28);
      ctx.globalAlpha = 1;
    }

    if (this.score > 0 && this.status === 'playing') {
      ctx.font = '800 48px Syne, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(24,24,27,0.08)';
      ctx.fillText(String(this.score), this.width / 2, 118);
    }

    ctx.filter = 'none';

    if (tracking) {
      perfMonitor.recordCanvasDraw('studio-stack', performance.now() - t0);
    }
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
