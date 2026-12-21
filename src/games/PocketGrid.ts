import type { GameConfig, GameHudSnapshot, TweakableMiniGameEngine } from '../types/app';
import { soundService } from '../services/soundService';
import { frameScheduler } from '../services/frameScheduler';
import { perfMonitor } from '../services/perfMonitor';
import { clampDt, computePocketWaveParams } from './math';

interface PocketTile {
  index: number;
  active: boolean;
  timer: number;
  maxTime: number;
  color: string;
  pressed: number;
  flash: number;
  missedFlash: number;
}

interface PooledRipple {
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

export class PocketGridEngine implements TweakableMiniGameEngine {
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
  private combo = 1;
  private level = 1;
  private lives = 3;
  private callout = '';
  private calloutTimer = 0;
  private gridSize: 4 | 5 = 4;
  private tiles: PocketTile[] = [];
  private ripples: PooledRipple[] = [];
  private rippleCursor = 0;
  private spawnTimer = 0;
  private tapsInLevel = 0;
  private lastHudSig = '';
  private boardRect = { x: 24, y: 120, size: 300 };

  constructor(
    canvas: HTMLCanvasElement,
    config: GameConfig,
    initialBest: number,
    onHud: (hud: GameHudSnapshot) => void,
    instanceKey = `pocket-${Math.random().toString(36).slice(2, 8)}`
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
    this.gridSize = config.gridSize ?? 4;
    this.taskId = `engine:${instanceKey}`;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.ripples.push({ active: false, x: 0, y: 0, r: 0, life: 0, color: '#2563EB' });
    }

    this.resetWorld();
  }

  private getButtonColors(): string[] {
    const p = this.config.palette;
    return [p.primary, p.secondary, p.accent, '#10B981'];
  }

  private rebuildBgCache(): void {
    if (!this.bgCtx) return;
    this.bgCache.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.bgCache.height = Math.max(1, Math.floor(this.height * this.dpr));
    const ctx = this.bgCtx;
    const pal = this.config.palette;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Matte handheld shell + speaker grille + recessed bezel baked once
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    const dotsY = this.boardRect.y - 34;
    ctx.beginPath();
    for (let i = -3; i <= 3; i++) {
      const dx = this.width / 2 + i * 10;
      ctx.moveTo(dx + 2, dotsY);
      ctx.arc(dx, dotsY, 2, 0, Math.PI * 2);
    }
    ctx.fill();

    const { x: bx, y: by, size } = this.boardRect;
    ctx.fillStyle = 'rgba(0,0,0,0.09)';
    this.roundRect(ctx, bx, by + 6, size, size, 28);
    ctx.fill();

    ctx.fillStyle = pal.surface;
    this.roundRect(ctx, bx, by, size, size, 26);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15,23,42,0.08)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    this.bgDirty = false;
  }

  private resetWorld(): void {
    this.status = 'playing';
    this.score = 0;
    this.combo = 1;
    this.level = 1;
    this.lives = this.config.extraGrace ? 4 : 3;
    this.tapsInLevel = 0;
    this.callout = '';
    this.calloutTimer = 0;
    this.accumulator = 0;
    this.spawnTimer = 0.25;
    this.gridSize = this.config.gridSize ?? 4;

    for (let i = 0; i < MAX_PARTICLES; i++) this.ripples[i].active = false;
    this.rippleCursor = 0;

    const total = this.gridSize * this.gridSize;
    const colors = this.getButtonColors();
    this.tiles = Array.from({ length: total }, (_, index) => ({
      index,
      active: false,
      timer: 0,
      maxTime: 2.5,
      color: colors[index % 4],
      pressed: 0,
      flash: 0,
      missedFlash: 0,
    }));

    this.computeBoardRect();
    this.bgDirty = true;
    this.activateRandomTile();
    this.emitHud(true);
  }

  private computeBoardRect(): void {
    const padX = 28;
    const topSafe = 112;
    const botSafe = 74;
    const availW = this.width - padX * 2;
    const availH = this.height - topSafe - botSafe;
    const size = Math.max(200, Math.min(availW, availH, 344));
    this.boardRect = {
      x: (this.width - size) / 2,
      y: topSafe + (availH - size) / 2,
      size,
    };
  }

  private activateRandomTile(): void {
    const params = computePocketWaveParams(this.level, this.config.speed, this.config.difficulty);
    let activeNow = 0;
    let candidateCount = 0;
    for (let i = 0; i < this.tiles.length; i++) {
      if (this.tiles[i].active) activeNow += 1;
      else candidateCount += 1;
    }
    if (activeNow >= params.activeCount || candidateCount === 0) return;

    let pickIdx = Math.floor(Math.random() * candidateCount);
    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      if (t.active) continue;
      if (pickIdx === 0) {
        const colors = this.getButtonColors();
        t.active = true;
        t.maxTime = params.tileLifetime;
        t.timer = params.tileLifetime;
        t.color = colors[Math.floor(Math.random() * colors.length)];
        break;
      }
      pickIdx -= 1;
    }
  }

  private spawnRipple(x: number, y: number, r: number, color: string): void {
    const slot = this.ripples[this.rippleCursor];
    this.rippleCursor = (this.rippleCursor + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.r = r;
    slot.life = 0;
    slot.color = color;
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
    soundService.playMechanicalClick(1.1);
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
    const sizeChanged = (config.gridSize ?? 4) !== this.gridSize;
    this.config = config;
    if (sizeChanged) {
      this.gridSize = config.gridSize ?? 4;
      this.resetWorld();
    } else {
      const colors = this.getButtonColors();
      for (let i = 0; i < this.tiles.length; i++) {
        if (this.tiles[i].active) {
          this.tiles[i].color = colors[this.tiles[i].index % colors.length];
        }
      }
    }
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
    this.computeBoardRect();
    this.bgDirty = true;
    this.rebuildBgCache();
    if (this.paused) this.render();
  }

  public triggerPrimaryDown(x: number, y: number): void {
    if (this.status === 'gameover') return;
    const { x: bx, y: by, size } = this.boardRect;
    const gap = this.gridSize === 5 ? 8 : 10;
    const innerPad = 14;
    const gridW = size - innerPad * 2;
    const cellSize = (gridW - gap * (this.gridSize - 1)) / this.gridSize;

    const col = Math.floor((x - bx - innerPad) / (cellSize + gap));
    const row = Math.floor((y - by - innerPad) / (cellSize + gap));
    if (col < 0 || col >= this.gridSize || row < 0 || row >= this.gridSize) return;

    const tile = this.tiles[row * this.gridSize + col];
    if (!tile) return;

    tile.pressed = 1;
    const cx = bx + innerPad + col * (cellSize + gap) + cellSize / 2;
    const cy = by + innerPad + row * (cellSize + gap) + cellSize / 2;

    if (tile.active) {
      const params = computePocketWaveParams(this.level, this.config.speed, this.config.difficulty);
      tile.active = false;
      tile.flash = 1;
      const mult = this.config.doublePoints ? 2 : 1;
      this.score += params.pointsPerTap * mult;
      if (this.score > this.best) this.best = this.score;
      this.combo = Math.min(8, this.combo + 1);
      this.tapsInLevel += 1;

      if (this.tapsInLevel >= 6) {
        this.tapsInLevel = 0;
        this.level += 1;
        this.callout = `مرحله ${this.level}`;
        this.calloutTimer = 0.85;
        soundService.playBonus();
      } else {
        soundService.playMechanicalClick(0.95 + Math.min(0.45, this.combo * 0.05));
      }

      this.spawnRipple(cx, cy, cellSize * 0.25, tile.color);
      this.activateRandomTile();
      this.emitHud(true);
    } else {
      tile.missedFlash = 1;
      this.combo = 1;
      this.lives -= 1;
      soundService.playGameOver();
      if (this.lives <= 0) this.status = 'gameover';
      this.emitHud(true);
    }
  }

  public triggerPrimaryUp(): void {
    // springs back in update
  }

  private stepPhysics(dt: number): void {
    this.calloutTimer = Math.max(0, this.calloutTimer - dt);
    if (this.calloutTimer === 0 && this.callout) this.callout = '';

    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      if (t.pressed > 0) t.pressed = Math.max(0, t.pressed - dt * 5.8);
      if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 3.8);
      if (t.missedFlash > 0) t.missedFlash = Math.max(0, t.missedFlash - dt * 3.2);

      if (this.status === 'playing' && t.active) {
        t.timer -= dt;
        if (t.timer <= 0) {
          t.active = false;
          t.missedFlash = 1;
          this.combo = 1;
          this.lives -= 1;
          if (this.lives <= 0) {
            this.status = 'gameover';
            soundService.playGameOver();
          } else {
            soundService.playTick();
          }
          this.emitHud(true);
        }
      }
    }

    if (this.status === 'playing') {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.activateRandomTile();
        this.spawnTimer = Math.max(0.28, (0.65 - this.level * 0.04) / this.config.speed);
      }
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const r = this.ripples[i];
      if (!r.active) continue;
      r.life += dt;
      r.r += dt * 110;
      if (r.life >= 0.36) r.active = false;
    }
  }

  private emitHud(force: boolean): void {
    const sig = `${this.score}|${this.best}|${this.level}|${this.lives}|${this.status}|${this.callout}`;
    if (!force && sig === this.lastHudSig) return;
    this.lastHudSig = sig;
    this.onHud({
      score: this.score,
      best: this.best,
      combo: this.combo,
      level: this.level,
      status: this.status,
      callout: this.callout || undefined,
    });
  }

  private render(): void {
    const tracking = perfMonitor.isEnabled();
    const t0 = tracking ? performance.now() : 0;

    const ctx = this.ctx;
    const pal = this.config.palette;

    if (this.bgDirty) this.rebuildBgCache();

    // Single offscreen blit for shell + speaker dots + recessed bezel
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.bgCache, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.filter = this.config.hueShift ? `hue-rotate(${this.config.hueShift}deg)` : 'none';

    ctx.font = '700 13px Vazirmatn, sans-serif';
    ctx.fillStyle = 'rgba(30,41,59,0.72)';
    ctx.textAlign = 'left';
    ctx.fillText(`مرحله ${this.level}`, this.boardRect.x + 6, this.boardRect.y - 12);

    const maxLives = this.config.extraGrace ? 4 : 3;
    for (let i = 0; i < maxLives; i++) {
      const lx = this.boardRect.x + this.boardRect.size - 12 - i * 16;
      ctx.fillStyle = i < this.lives ? '#FF375F' : 'rgba(30,41,59,0.14)';
      ctx.beginPath();
      ctx.arc(lx, this.boardRect.y - 17, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    const { x: bx, y: by, size } = this.boardRect;
    const innerPad = 14;
    const gap = this.gridSize === 5 ? 8 : 10;
    const gridW = size - innerPad * 2;
    const cellSize = (gridW - gap * (this.gridSize - 1)) / this.gridSize;
    const radius = this.gridSize === 5 ? 11 : 14;
    const depth = 4.5;

    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        const tile = this.tiles[r * this.gridSize + c];
        if (!tile) continue;
        const tx = bx + innerPad + c * (cellSize + gap);
        const ty = by + innerPad + r * (cellSize + gap);
        const pressOffset = tile.pressed * depth * 0.85;
        const faceH = cellSize - depth * 0.35;

        ctx.fillStyle = tile.active
          ? this.shadeColor(tile.color, -28)
          : tile.missedFlash > 0.1
            ? '#DC2626'
            : '#CBD5E1';
        this.roundRect(ctx, tx, ty + depth, cellSize, faceH, radius);
        ctx.fill();

        ctx.fillStyle = tile.active
          ? tile.color
          : tile.flash > 0.15
            ? '#D1FAE5'
            : tile.missedFlash > 0.15
              ? '#FEE2E2'
              : '#FFFFFF';
        this.roundRect(ctx, tx, ty + pressOffset, cellSize, faceH, radius);
        ctx.fill();

        ctx.strokeStyle = tile.active ? 'rgba(255,255,255,0.45)' : 'rgba(15,23,42,0.06)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const cx = tx + cellSize / 2;
        const cy = ty + pressOffset + faceH / 2;
        if (tile.active) {
          const frac = Math.max(0, tile.timer / tile.maxTime);
          const rr = cellSize * 0.27;
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(cx, cy, rr, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(cx, cy, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(15,23,42,0.07)';
          ctx.beginPath();
          ctx.arc(cx, cy, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Pooled ripples without save/restore
    ctx.lineWidth = 3;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const r = this.ripples[i];
      if (!r.active) continue;
      ctx.globalAlpha = Math.max(0, (1 - r.life / 0.36) * 0.72);
      ctx.strokeStyle = r.color;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (this.callout && this.status === 'playing') {
      ctx.font = '800 15px Vazirmatn, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = pal.primary;
      ctx.fillText(this.callout, this.width / 2, by + size + 30);
    }

    ctx.filter = 'none';

    if (tracking) {
      perfMonitor.recordCanvasDraw('pocket-grid', performance.now() - t0);
    }
  }

  private shadeColor(hex: string, percent: number): string {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return '#1E293B';
    const num = parseInt(clean, 16);
    const r = Math.max(0, Math.min(255, (num >> 16) + percent));
    const g = Math.max(0, Math.min(255, ((num >> 8) & 0xff) + percent));
    const b = Math.max(0, Math.min(255, (num & 0xff) + percent));
    return `rgb(${r},${g},${b})`;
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
