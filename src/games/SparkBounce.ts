import type { GameConfig, GameHudSnapshot, TweakableMiniGameEngine } from '../types/app';
import { soundService } from '../services/soundService';
import { frameScheduler } from '../services/frameScheduler';
import { perfMonitor } from '../services/perfMonitor';
import { clampDt, computePaddleX } from './math';

interface Brick {
  active: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  color: string;
  gold: boolean;
  flash: number;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

interface TrailPoint {
  x: number;
  y: number;
  life: number;
}

const MAX_PARTICLES = 64;
const TRAIL_LENGTH = 10;

/**
 * SparkBounce (توپ جرقه)
 * High-refresh (60Hz-120Hz+) delta-time kinetic paddle & brick-breaker arcade game.
 * Supports silky 1:1 horizontal finger drag AND instant tap-to-steer with zero stuck states.
 */
export class SparkBounceEngine implements TweakableMiniGameEngine {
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
  private lives = 3;
  private lastHudSig = '';

  // Paddle (direct spring-tracked X, zero lag)
  private paddleX = 195;
  private targetPaddleX = 195;
  private paddleW = 94;
  private paddleH = 14;
  private paddleY = 470;
  private pointerActive = false;
  private paddleRecoil = 0;

  // Ball
  private ballX = 195;
  private ballY = 400;
  private ballVx = 175;
  private ballVy = -335;
  private ballR = 8.5;
  private ballLaunchHold = 0.25;
  private trail: TrailPoint[] = [];
  private trailCursor = 0;

  // Entities & Juice
  private bricks: Brick[] = [];
  private particles: SparkParticle[] = [];
  private particleCursor = 0;
  private shakeTimer = 0;
  private shakeAmp = 0;
  private waveBannerTimer = 0;

  constructor(
    canvas: HTMLCanvasElement,
    config: GameConfig,
    initialBest: number,
    onHud: (hud: GameHudSnapshot) => void,
    instanceKey = `spark-${Math.random().toString(36).slice(2, 8)}`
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
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 0.4,
        color: '#FFFFFF',
      });
    }
    for (let i = 0; i < TRAIL_LENGTH; i++) {
      this.trail.push({ x: 0, y: 0, life: 0 });
    }

    this.resetWorld();
  }

  private getBrickColors(): string[] {
    const p = this.config.palette;
    return [p.primary, '#FF9F0A', '#30D158', p.accent, p.secondary];
  }

  private rebuildBgCache(): void {
    if (!this.bgCtx) return;
    this.bgCache.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.bgCache.height = Math.max(1, Math.floor(this.height * this.dpr));
    const ctx = this.bgCtx;
    const pal = this.config.palette;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Rich dark obsidian or matte palette backdrop with subtle architectural grid
    const grad = ctx.createLinearGradient(0, 0, 0, this.height);
    grad.addColorStop(0, pal.bg);
    grad.addColorStop(1, pal.surface);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    const step = 36;
    ctx.beginPath();
    for (let x = step; x < this.width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = step; y < this.height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();

    // Soft ambient lane under paddle
    const glow = ctx.createRadialGradient(
      this.width * 0.5,
      this.paddleY + 24,
      12,
      this.width * 0.5,
      this.paddleY + 24,
      this.width * 0.55
    );
    glow.addColorStop(0, 'rgba(255, 55, 95, 0.14)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, this.paddleY - 120, this.width, 180);

    this.bgDirty = false;
  }

  private buildWave(waveNum: number): void {
    const cols = 5;
    const rows = Math.min(5, 3 + Math.floor((waveNum - 1) / 2));
    const padX = 18;
    const gap = 8;
    const brickW = (this.width - padX * 2 - gap * (cols - 1)) / cols;
    const brickH = 22;
    const topY = 74;
    const colors = this.getBrickColors();

    this.bricks = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Leave playful symmetrical gaps on later waves
        if (waveNum >= 2 && r === rows - 1 && (c === 1 || c === 3)) continue;
        const gold = r === 0 && c === 2;
        const maxHp = r === 0 && waveNum >= 2 ? 2 : 1;
        this.bricks.push({
          active: true,
          x: padX + c * (brickW + gap),
          y: topY + r * (brickH + gap),
          w: brickW,
          h: brickH,
          hp: maxHp,
          maxHp,
          color: gold ? '#FFD60A' : colors[(r + waveNum) % colors.length],
          gold,
          flash: 0,
        });
      }
    }
    this.waveBannerTimer = 0.75;
  }

  private resetBallOnPaddle(): void {
    this.ballX = this.paddleX;
    this.ballY = this.paddleY - this.ballR - 4;
    const baseSpeed = (340 + Math.min(180, (this.level - 1) * 26)) * this.config.speed;
    const angle = (Math.random() > 0.5 ? 1 : -1) * (0.42 + Math.random() * 0.24);
    this.ballVx = Math.sin(angle) * baseSpeed;
    this.ballVy = -Math.cos(angle) * baseSpeed;
    this.ballLaunchHold = 0.35;
    for (let i = 0; i < TRAIL_LENGTH; i++) {
      this.trail[i].life = 0;
    }
  }

  private resetWorld(): void {
    this.status = 'playing';
    this.score = 0;
    this.combo = 1;
    this.level = 1;
    this.lives = this.config.extraGrace ? 4 : 3;
    const objScale = Math.max(0.75, Math.min(1.4, this.config.objectScale ?? 1));
    this.paddleW = Math.min(150, Math.max(66, this.width * 0.27 * objScale));
    this.ballR = Math.max(6.5, Math.min(13, 8.5 * (0.65 + objScale * 0.35)));
    this.paddleY = Math.round(this.height * 0.84);
    this.paddleX = this.width * 0.5;
    this.targetPaddleX = this.width * 0.5;
    this.pointerActive = false;
    this.paddleRecoil = 0;
    this.shakeTimer = 0;
    this.shakeAmp = 0;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].active = false;
    }
    this.particleCursor = 0;

    this.buildWave(1);
    this.resetBallOnPaddle();
    this.bgDirty = true;
    this.emitHud(true);
  }

  private spawnBurst(x: number, y: number, color: string, count = 8): void {
    const scaled = Math.max(4, Math.round(count * perfMonitor.getParticleScale()));
    for (let i = 0; i < scaled; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 190;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.vx = Math.cos(a) * spd;
      slot.vy = Math.sin(a) * spd;
      slot.size = 2.4 + Math.random() * 3.2;
      slot.life = 0;
      slot.maxLife = 0.26 + Math.random() * 0.26;
      slot.color = color;
    }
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
    this.pointerActive = false;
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
    this.config = config;
    const objScale = Math.max(0.75, Math.min(1.4, config.objectScale ?? 1));
    this.paddleW = Math.min(150, Math.max(66, this.width * 0.27 * objScale));
    this.ballR = Math.max(6.5, Math.min(13, 8.5 * (0.65 + objScale * 0.35)));
    this.paddleX = computePaddleX(this.paddleX, this.paddleW, this.width, 10);
    this.targetPaddleX = computePaddleX(this.targetPaddleX, this.paddleW, this.width, 10);
    if (config.soundMood) soundService.setMood(config.soundMood);
    this.bgDirty = true;
    this.rebuildBgCache();
    if (this.paused) this.render();
  }

  public resize(width: number, height: number): void {
    const prevW = this.width;
    this.width = Math.max(240, width);
    this.height = Math.max(280, height);
    this.dpr = Math.min(window.devicePixelRatio || 1, perfMonitor.getDprCap());
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    this.paddleW = Math.min(116, Math.max(82, this.width * 0.27));
    this.paddleY = Math.round(this.height * 0.84);
    const ratio = prevW > 0 ? this.paddleX / prevW : 0.5;
    this.paddleX = computePaddleX(this.width * ratio, this.paddleW, this.width, 10);
    this.targetPaddleX = this.paddleX;

    // Reflow active bricks proportionally to new width
    if (this.bricks.length > 0 && prevW !== this.width) {
      const scaleX = this.width / Math.max(1, prevW);
      for (let i = 0; i < this.bricks.length; i++) {
        this.bricks[i].x *= scaleX;
        this.bricks[i].w *= scaleX;
      }
    }

    this.bgDirty = true;
    this.rebuildBgCache();
    if (this.paused) this.render();
  }

  public triggerPrimaryDown(x: number): void {
    if (this.status === 'gameover') return;
    this.pointerActive = true;
    this.targetPaddleX = computePaddleX(x, this.paddleW, this.width, 10);
    if (this.ballLaunchHold > 0) {
      this.ballLaunchHold = 0;
      soundService.playTap();
    }
  }

  public triggerPrimaryMove(x: number): void {
    if (this.status === 'gameover' || !this.pointerActive) return;
    this.targetPaddleX = computePaddleX(x, this.paddleW, this.width, 10);
  }

  public triggerPrimaryUp(): void {
    this.pointerActive = false;
  }

  private stepPhysics(dt: number): void {
    if (this.waveBannerTimer > 0) this.waveBannerTimer = Math.max(0, this.waveBannerTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.paddleRecoil > 0) this.paddleRecoil = Math.max(0, this.paddleRecoil - dt * 18);

    // Update particles regardless of status
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const pt = this.particles[i];
      if (!pt.active) continue;
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        pt.active = false;
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 260 * dt;
    }

    if (this.status === 'gameover') return;

    // Frame-rate independent smooth exponential paddle tracking
    const trackRate = 24 * Math.max(0.7, this.config.sensitivity);
    const lerp = 1 - Math.exp(-trackRate * dt);
    this.paddleX += (this.targetPaddleX - this.paddleX) * lerp;
    this.paddleX = computePaddleX(this.paddleX, this.paddleW, this.width, 10);

    // Trail decay
    for (let i = 0; i < TRAIL_LENGTH; i++) {
      if (this.trail[i].life > 0) this.trail[i].life = Math.max(0, this.trail[i].life - dt * 5.2);
    }

    if (this.ballLaunchHold > 0) {
      this.ballLaunchHold -= dt;
      this.ballX = this.paddleX;
      this.ballY = this.paddleY - this.ballR - 4;
      return;
    }

    // Record trail point
    const tp = this.trail[this.trailCursor];
    this.trailCursor = (this.trailCursor + 1) % TRAIL_LENGTH;
    tp.x = this.ballX;
    tp.y = this.ballY;
    tp.life = 1;

    // Advance ball with real delta-time
    this.ballX += this.ballVx * dt;
    this.ballY += this.ballVy * dt;

    // Wall collisions
    const wallPad = 6;
    if (this.ballX - this.ballR < wallPad) {
      this.ballX = wallPad + this.ballR;
      this.ballVx = Math.abs(this.ballVx);
      soundService.playTap();
    } else if (this.ballX + this.ballR > this.width - wallPad) {
      this.ballX = this.width - wallPad - this.ballR;
      this.ballVx = -Math.abs(this.ballVx);
      soundService.playTap();
    }
    if (this.ballY - this.ballR < wallPad) {
      this.ballY = wallPad + this.ballR;
      this.ballVy = Math.abs(this.ballVy);
      soundService.playTap();
    }

    // Paddle collision
    const pLeft = this.paddleX - this.paddleW * 0.5;
    const pRight = this.paddleX + this.paddleW * 0.5;
    const pTop = this.paddleY - this.paddleH * 0.5;
    if (
      this.ballVy > 0 &&
      this.ballY + this.ballR >= pTop &&
      this.ballY - this.ballR <= pTop + this.paddleH + 8 &&
      this.ballX >= pLeft - 6 &&
      this.ballX <= pRight + 6
    ) {
      const hitOffset = (this.ballX - this.paddleX) / (this.paddleW * 0.5);
      const clampedOffset = Math.max(-0.92, Math.min(0.92, hitOffset));
      const currentSpeed = Math.hypot(this.ballVx, this.ballVy);
      const maxSpeed = 620 * this.config.speed;
      const nextSpeed = Math.min(maxSpeed, currentSpeed * 1.015);
      const bounceAngle = clampedOffset * 1.02;
      this.ballVx = Math.sin(bounceAngle) * nextSpeed;
      this.ballVy = -Math.max(220, Math.cos(bounceAngle) * nextSpeed);
      this.ballY = pTop - this.ballR - 1;
      this.paddleRecoil = 1;
      this.combo = 1;
      this.spawnBurst(this.ballX, pTop, '#FFFFFF', 5);
      soundService.playTap();
      this.emitHud();
    }

    // Brick collisions
    let aliveBricks = 0;
    for (let i = 0; i < this.bricks.length; i++) {
      const b = this.bricks[i];
      if (!b.active) continue;
      aliveBricks += 1;
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 6);

      const nearestX = Math.max(b.x, Math.min(this.ballX, b.x + b.w));
      const nearestY = Math.max(b.y, Math.min(this.ballY, b.y + b.h));
      const dx = this.ballX - nearestX;
      const dy = this.ballY - nearestY;
      if (dx * dx + dy * dy <= this.ballR * this.ballR) {
        if (Math.abs(dx) > Math.abs(dy)) {
          this.ballVx = dx >= 0 ? Math.abs(this.ballVx) : -Math.abs(this.ballVx);
        } else {
          this.ballVy = dy >= 0 ? Math.abs(this.ballVy) : -Math.abs(this.ballVy);
        }

        b.hp -= 1;
        b.flash = 1;
        if (b.hp <= 0) {
          b.active = false;
          aliveBricks -= 1;
          const pts = (b.gold ? 5 : 1) * this.combo * (this.config.doublePoints ? 2 : 1);
          this.score += pts;
          if (this.score > this.best) this.best = this.score;
          this.combo = Math.min(8, this.combo + (this.config.fastCombo ? 2 : 1));
          this.shakeTimer = b.gold ? 0.14 : 0.07;
          this.shakeAmp = b.gold ? 4.5 : 2.2;
          this.spawnBurst(b.x + b.w * 0.5, b.y + b.h * 0.5, b.color, b.gold ? 14 : 8);
          if (b.gold || this.combo >= 4) {
            soundService.playCombo(this.combo);
          } else {
            soundService.playScore(this.combo);
          }
        } else {
          this.spawnBurst(nearestX, nearestY, '#FFFFFF', 4);
          soundService.playTap();
        }
        this.emitHud();
        break;
      }
    }

    // Clear wave -> next wave
    if (aliveBricks === 0) {
      this.level += 1;
      this.score += 10 * (this.config.doublePoints ? 2 : 1);
      if (this.score > this.best) this.best = this.score;
      this.buildWave(this.level);
      this.resetBallOnPaddle();
      soundService.playBonus();
      this.emitHud(true);
      return;
    }

    // Bottom miss
    if (this.ballY - this.ballR > this.height + 10) {
      this.lives -= 1;
      this.combo = 1;
      this.shakeTimer = 0.16;
      this.shakeAmp = 5;
      if (this.lives <= 0) {
        this.status = 'gameover';
        soundService.playGameOver();
        this.emitHud(true);
      } else {
        this.resetBallOnPaddle();
        soundService.playTap();
        this.emitHud();
      }
    }
  }

  private render(): void {
    const t0 = perfMonitor.isEnabled() ? performance.now() : 0;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.shakeTimer > 0) {
      const s = this.shakeAmp * (this.shakeTimer / 0.16);
      ctx.translate((Math.random() - 0.5) * s * 2, (Math.random() - 0.5) * s * 2);
    }

    ctx.drawImage(this.bgCache, 0, 0, this.width, this.height);

    // Bricks
    for (let i = 0; i < this.bricks.length; i++) {
      const b = this.bricks[i];
      if (!b.active) continue;
      ctx.fillStyle = b.flash > 0 ? '#FFFFFF' : b.color;
      this.roundRect(ctx, b.x, b.y, b.w, b.h, 7);
      ctx.fill();

      // Top catch-light specular bar
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      this.roundRect(ctx, b.x + 3, b.y + 2, b.w - 6, 4, 2);
      ctx.fill();

      if (b.hp > 1) {
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 1.5;
        this.roundRect(ctx, b.x + 1, b.y + 1, b.w - 2, b.h - 2, 6);
        ctx.stroke();
      }
    }

    // Ball trail
    for (let i = 0; i < TRAIL_LENGTH; i++) {
      const tp = this.trail[i];
      if (tp.life <= 0) continue;
      ctx.globalAlpha = tp.life * 0.34;
      ctx.fillStyle = this.config.palette.primary;
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, this.ballR * (0.4 + tp.life * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Kinetic Paddle
    const py = this.paddleY + this.paddleRecoil * 4;
    const px = this.paddleX - this.paddleW * 0.5;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    this.roundRect(ctx, px, py - this.paddleH * 0.5 + 4, this.paddleW, this.paddleH, 999);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    this.roundRect(ctx, px, py - this.paddleH * 0.5, this.paddleW, this.paddleH, 999);
    ctx.fill();

    // Accent strip inside paddle
    ctx.fillStyle = this.config.palette.primary;
    this.roundRect(ctx, px + 14, py - 2.5, this.paddleW - 28, 5, 999);
    ctx.fill();

    // Energy Ball
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(this.ballX, this.ballY, this.ballR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = this.config.palette.primary;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Lives dots (minimal, top-center clear of HUD pills)
    const dotGap = 13;
    const startX = this.width * 0.5 - ((this.lives - 1) * dotGap) * 0.5;
    for (let l = 0; l < this.lives; l++) {
      ctx.fillStyle = this.config.palette.primary;
      ctx.beginPath();
      ctx.arc(startX + l * dotGap, 29, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const pt = this.particles[i];
      if (!pt.active) continue;
      const frac = pt.life / pt.maxLife;
      ctx.globalAlpha = 1 - frac;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (1 - frac * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Subtle wave clear indicator
    if (this.waveBannerTimer > 0 && this.level > 1) {
      ctx.globalAlpha = Math.min(1, this.waveBannerTimer * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 18px Vazirmatn, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`موج ${this.level}`, this.width * 0.5, this.height * 0.52);
      ctx.globalAlpha = 1;
    }

    if (perfMonitor.isEnabled()) {
      perfMonitor.recordCanvasDraw('spark-bounce', performance.now() - t0);
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}
