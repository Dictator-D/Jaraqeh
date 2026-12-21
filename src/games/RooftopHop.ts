import type { GameConfig, GameHudSnapshot, TweakableMiniGameEngine } from '../types/app';
import { soundService } from '../services/soundService';
import { frameScheduler } from '../services/frameScheduler';
import { perfMonitor } from '../services/perfMonitor';
import { applyVariableJumpCut, clampDt, computeAirBonus, computeJumpVelocity } from './math';

interface Obstacle {
  active: boolean;
  x: number;
  w: number;
  h: number;
  kind: 'crate' | 'ac' | 'ramp';
}

interface PooledDust {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
}

interface PooledBonus {
  active: boolean;
  x: number;
  y: number;
  text: string;
  life: number;
}

const FIXED_STEP = 1 / 60;
const MAX_CATCHUP = 4;
const MAX_PARTICLES = 64;
const MAX_OBSTACLES = 12;

export class RooftopHopEngine implements TweakableMiniGameEngine {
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
  private callout = '';

  private groundY = 410;
  private bikeX = 96;
  private bikeY = 410;
  private prevBikeY = 410;
  private bikeVy = 0;
  private onGround = true;
  private squash = 1;
  private pitch = 0;
  private wheelAngle = 0;
  private jumpHeld = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private usedRampInAir = false;
  private maxHeightInAir = 0;

  private scroll = 0;
  private spawnTimer = 1.4;
  private obstacles: Obstacle[] = [];
  private dust: PooledDust[] = [];
  private dustCursor = 0;
  private bonuses: PooledBonus[] = [];
  private bonusCursor = 0;
  private scoreAccum = 0;
  private elapsed = 0;
  private lastHudSig = '';

  constructor(
    canvas: HTMLCanvasElement,
    config: GameConfig,
    initialBest: number,
    onHud: (hud: GameHudSnapshot) => void,
    instanceKey = `hop-${Math.random().toString(36).slice(2, 8)}`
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
      this.dust.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, r: 0, life: 0 });
      this.bonuses.push({ active: false, x: 0, y: 0, text: '', life: 0 });
    }
    for (let i = 0; i < MAX_OBSTACLES; i++) {
      this.obstacles.push({ active: false, x: 0, w: 30, h: 30, kind: 'crate' });
    }

    this.resetWorld();
  }

  private rebuildBgCache(): void {
    if (!this.bgCtx) return;
    this.bgCache.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.bgCache.height = Math.max(1, Math.floor(this.height * this.dpr));
    const ctx = this.bgCtx;
    const pal = this.config.palette;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Pre-bake golden-hour sky gradient + warm sun disc + rooftop base
    const sky = ctx.createLinearGradient(0, 0, 0, this.groundY);
    sky.addColorStop(0, pal.bg);
    sky.addColorStop(1, pal.primary);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, this.width, this.height);

    const sunX = this.width * 0.68;
    const sunY = this.height * 0.28;
    const sunR = Math.min(82, this.width * 0.21);
    ctx.fillStyle = pal.id === 'hop-clay' ? '#FDE6C4' : '#FFF7ED';
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    this.bgDirty = false;
  }

  private spawnDust(x: number, y: number, vx: number, vy: number, r: number): void {
    const slot = this.dust[this.dustCursor];
    this.dustCursor = (this.dustCursor + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.r = r;
    slot.life = 0;
  }

  private spawnBonus(x: number, y: number, text: string): void {
    const slot = this.bonuses[this.bonusCursor];
    this.bonusCursor = (this.bonusCursor + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.text = text;
    slot.life = 0;
  }

  private spawnObstacle(kind: Obstacle['kind'], w: number, h: number): void {
    for (let i = 0; i < MAX_OBSTACLES; i++) {
      const ob = this.obstacles[i];
      if (!ob.active) {
        ob.active = true;
        ob.x = this.width + 40;
        ob.w = w;
        ob.h = h;
        ob.kind = kind;
        break;
      }
    }
  }

  private resetWorld(): void {
    this.groundY = Math.round(this.height * 0.72);
    this.bikeX = Math.max(78, Math.min(110, this.width * 0.26));
    this.bikeY = this.groundY;
    this.prevBikeY = this.groundY;
    this.bikeVy = 0;
    this.onGround = true;
    this.squash = 1;
    this.pitch = 0;
    this.jumpHeld = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.usedRampInAir = false;
    this.maxHeightInAir = 0;
    this.status = 'playing';
    this.score = 0;
    this.callout = '';
    this.scroll = 0;
    this.spawnTimer = 1.45;
    this.scoreAccum = 0;
    this.elapsed = 0;
    this.accumulator = 0;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.dust[i].active = false;
      this.bonuses[i].active = false;
    }
    for (let i = 0; i < MAX_OBSTACLES; i++) {
      this.obstacles[i].active = false;
    }
    this.dustCursor = 0;
    this.bonusCursor = 0;
    this.bgDirty = true;
    this.emitHud(true);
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
    this.bgDirty = true;
    this.rebuildBgCache();
    if (this.paused) this.render(1);
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(240, width);
    this.height = Math.max(280, height);
    this.dpr = Math.min(window.devicePixelRatio || 1, perfMonitor.getDprCap());
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.groundY = Math.round(this.height * 0.72);
    this.bikeX = Math.max(78, Math.min(110, this.width * 0.26));
    if (this.onGround) {
      this.bikeY = this.groundY;
      this.prevBikeY = this.groundY;
    }
    this.bgDirty = true;
    this.rebuildBgCache();
    if (this.paused) this.render(1);
  }

  public triggerPrimaryDown(): void {
    if (this.status === 'gameover') return;
    this.jumpHeld = true;
    this.jumpBufferTimer = 0.14;
    this.tryExecuteJump();
  }

  public triggerPrimaryUp(): void {
    this.jumpHeld = false;
    this.bikeVy = applyVariableJumpCut(this.bikeVy, 0.52);
  }

  private tryExecuteJump(): void {
    if (this.onGround || this.coyoteTimer > 0) {
      const baseJump = -540 * (0.94 + this.config.sensitivity * 0.08);
      this.bikeVy = computeJumpVelocity(baseJump, this.config.lowGravity);
      this.onGround = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.squash = 1.18;
      soundService.playJump();
      for (let i = 0; i < 6; i++) {
        this.spawnDust(
          this.bikeX - 10 + (Math.random() - 0.5) * 14,
          this.groundY - 2,
          -60 - Math.random() * 60,
          -15 - Math.random() * 35,
          4 + Math.random() * 4
        );
      }
    }
  }

  private stepPhysics(dt: number): void {
    this.prevBikeY = this.bikeY;
    this.elapsed += dt;
    if (this.status === 'gameover') {
      this.updateEffects(dt);
      return;
    }

    const speed = (245 + Math.min(160, this.score * 2.2 * this.config.difficulty)) * this.config.speed;
    this.scroll += speed * dt;
    this.wheelAngle += (speed * dt) / 14;
    this.scoreAccum += speed * dt;

    if (this.scoreAccum >= 85) {
      this.scoreAccum -= 85;
      this.score += this.config.doublePoints ? 2 : 1;
      if (this.score > this.best) this.best = this.score;
    }

    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer -= dt;
      this.tryExecuteJump();
    }

    const gravity = this.config.lowGravity ? 1080 : 1420;
    if (!this.onGround) {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      const heldGrav = this.jumpHeld && this.bikeVy < 0 ? gravity * 0.78 : gravity;
      this.bikeVy += heldGrav * dt;
      this.bikeY += this.bikeVy * dt;
      this.maxHeightInAir = Math.max(this.maxHeightInAir, this.groundY - this.bikeY);
      const targetPitch = Math.max(-0.42, Math.min(0.28, this.bikeVy / 1000));
      this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 10);

      if (this.bikeY >= this.groundY) {
        this.bikeY = this.groundY;
        this.bikeVy = 0;
        this.onGround = true;
        this.squash = 0.78;
        this.pitch = -0.14;
        const airBonus = computeAirBonus(this.maxHeightInAir, this.usedRampInAir);
        if (airBonus >= 10) {
          this.score += airBonus;
          if (this.score > this.best) this.best = this.score;
          this.spawnBonus(this.bikeX + 8, this.groundY - 56, '+۱۰ هوایی');
          soundService.playBonus();
        }
        this.usedRampInAir = false;
        this.maxHeightInAir = 0;
        for (let i = 0; i < 6; i++) {
          this.spawnDust(
            this.bikeX + (Math.random() - 0.5) * 26,
            this.groundY - 2,
            -80 - Math.random() * 50,
            -20 - Math.random() * 35,
            4 + Math.random() * 3.5
          );
        }
      }
    } else {
      this.coyoteTimer = 0.1;
      this.pitch += (0 - this.pitch) * Math.min(1, dt * 12);
    }
    this.squash += (1 - this.squash) * Math.min(1, dt * 12);

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.elapsed > 0.7) {
      const r = Math.random();
      const kind: Obstacle['kind'] = r < 0.3 ? 'ramp' : r < 0.65 ? 'crate' : 'ac';
      const w = kind === 'ramp' ? 54 : kind === 'ac' ? 38 : 28;
      const h = kind === 'ramp' ? 26 : kind === 'ac' ? 34 : 30;
      this.spawnObstacle(kind, w, h);
      const minGap = Math.max(0.88, 1.55 / (this.config.speed * (0.85 + this.config.difficulty * 0.15)));
      this.spawnTimer = minGap + Math.random() * 0.65;
    }

    const bikeLeft = this.bikeX - 18;
    const bikeRight = this.bikeX + 20;
    const bikeBottom = this.bikeY;
    for (let i = 0; i < MAX_OBSTACLES; i++) {
      const ob = this.obstacles[i];
      if (!ob.active) continue;
      ob.x -= speed * dt;
      if (ob.x + ob.w <= -40) {
        ob.active = false;
        continue;
      }
      const obLeft = ob.x + 4;
      const obRight = ob.x + ob.w - 4;
      const obTop = this.groundY - ob.h + 4;
      if (bikeRight > obLeft && bikeLeft < obRight) {
        if (ob.kind === 'ramp') {
          if (bikeBottom >= obTop + 6 && this.bikeVy >= -120) {
            this.bikeVy = computeJumpVelocity(-610, this.config.lowGravity);
            this.onGround = false;
            this.usedRampInAir = true;
            this.pitch = -0.38;
            this.squash = 1.22;
            soundService.playBonus();
            this.spawnBonus(ob.x + ob.w / 2, obTop - 22, 'رمپ!');
          }
        } else if (bikeBottom > obTop) {
          this.status = 'gameover';
          soundService.playGameOver();
          this.emitHud(true);
          return;
        }
      }
    }

    this.updateEffects(dt);
    this.emitHud(false);
  }

  private updateEffects(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const d = this.dust[i];
      if (d.active) {
        d.life += dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.r += dt * 10;
        if (d.life >= 0.45) d.active = false;
      }
      const b = this.bonuses[i];
      if (b.active) {
        b.life += dt;
        b.y -= dt * 42;
        if (b.life >= 0.9) b.active = false;
      }
    }
  }

  private emitHud(force: boolean): void {
    const sig = `${this.score}|${this.best}|${this.status}`;
    if (!force && sig === this.lastHudSig) return;
    this.lastHudSig = sig;
    this.onHud({
      score: this.score,
      best: this.best,
      combo: this.usedRampInAir ? 2 : 1,
      level: 1 + Math.floor(this.score / 30),
      status: this.status,
      callout: this.callout || undefined,
    });
  }

  private render(alpha: number): void {
    const tracking = perfMonitor.isEnabled();
    const t0 = tracking ? performance.now() : 0;

    const ctx = this.ctx;
    const pal = this.config.palette;
    const renderBikeY = this.prevBikeY + (this.bikeY - this.prevBikeY) * alpha;

    if (this.bgDirty) this.rebuildBgCache();

    // Offscreen blit for sky gradient + sun disc
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.bgCache, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.filter = this.config.hueShift ? `hue-rotate(${this.config.hueShift}deg)` : 'none';

    this.drawSkyline(ctx, this.scroll * 0.14, this.groundY - 40, pal.surface, 0.36, 72, 118);
    this.drawSkyline(ctx, this.scroll * 0.32, this.groundY - 12, pal.accent, 0.62, 54, 92);

    ctx.fillStyle = pal.accent;
    ctx.fillRect(0, this.groundY, this.width, this.height - this.groundY);

    ctx.fillStyle = pal.id === 'hop-clay' ? '#8D6E63' : '#475569';
    ctx.fillRect(0, this.groundY, this.width, 10);

    // Batched rooftop windows
    ctx.fillStyle = 'rgba(254, 215, 170, 0.28)';
    const winStep = 44;
    const winOff = ((this.scroll * 0.85) % winStep + winStep) % winStep;
    for (let x = -winOff; x < this.width + winStep; x += winStep) {
      ctx.fillRect(x, this.groundY + 28, 18, 22);
      ctx.fillRect(x, this.groundY + 66, 18, 22);
    }

    // Batched safety rail
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, this.groundY - 16);
    ctx.lineTo(this.width, this.groundY - 16);
    const postStep = 58;
    const postOff = (this.scroll % postStep + postStep) % postStep;
    for (let x = -postOff; x < this.width + postStep; x += postStep) {
      ctx.moveTo(x, this.groundY - 16);
      ctx.lineTo(x, this.groundY);
    }
    ctx.stroke();

    for (let i = 0; i < MAX_OBSTACLES; i++) {
      const ob = this.obstacles[i];
      if (!ob.active) continue;
      if (ob.kind === 'ramp') {
        ctx.fillStyle = pal.secondary;
        ctx.beginPath();
        ctx.moveTo(ob.x, this.groundY);
        ctx.lineTo(ob.x + ob.w, this.groundY - ob.h);
        ctx.lineTo(ob.x + ob.w, this.groundY);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = pal.primary;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(ob.x, this.groundY);
        ctx.lineTo(ob.x + ob.w, this.groundY - ob.h);
        ctx.stroke();
      } else if (ob.kind === 'ac') {
        ctx.fillStyle = '#E2E8F0';
        this.roundRect(ctx, ob.x, this.groundY - ob.h, ob.w, ob.h, 4);
        ctx.fill();
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(ob.x + ob.w * 0.42, this.groundY - ob.h * 0.5, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(ob.x + ob.w - 9, this.groundY - ob.h + 6, 5, ob.h - 12);
      } else {
        ctx.fillStyle = '#B45309';
        this.roundRect(ctx, ob.x, this.groundY - ob.h, ob.w, ob.h, 3);
        ctx.fill();
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ob.x + 3, this.groundY - ob.h + 3);
        ctx.lineTo(ob.x + ob.w - 3, this.groundY - 3);
        ctx.stroke();
      }
    }

    // Batched dust puffs without save/restore
    ctx.fillStyle = '#FFF7ED';
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const d = this.dust[i];
      if (!d.active) continue;
      ctx.globalAlpha = Math.max(0, (1 - d.life / 0.45) * 0.72);
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    this.drawBike(ctx, this.bikeX, renderBikeY, this.pitch, this.squash, pal.secondary);

    ctx.font = '800 15px Vazirmatn, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const b = this.bonuses[i];
      if (!b.active) continue;
      ctx.globalAlpha = Math.max(0, 1 - b.life / 0.9);
      ctx.fillText(b.text, b.x, b.y);
    }
    ctx.globalAlpha = 1;
    ctx.filter = 'none';

    if (tracking) {
      perfMonitor.recordCanvasDraw('rooftop-hop', performance.now() - t0);
    }
  }

  private drawSkyline(
    ctx: CanvasRenderingContext2D,
    scroll: number,
    baseY: number,
    color: string,
    alpha: number,
    minH: number,
    maxH: number
  ): void {
    const widths = [44, 62, 38, 56, 70, 48, 52];
    const totalW = 412;
    let x = -(scroll % totalW) - totalW;
    let idx = 0;
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    while (x < this.width + totalW) {
      const w = widths[idx % widths.length];
      const h = minH + ((idx * 37) % Math.max(10, maxH - minH));
      ctx.fillRect(x, baseY - h, w, h + 120);
      x += w + 6;
      idx += 1;
    }
    ctx.globalAlpha = 1;
  }

  private drawBike(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    pitch: number,
    squash: number,
    bodyColor: string
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(2 - squash, squash);
    ctx.rotate(pitch);

    const wheelR = 11;
    for (const wx of [-16, 18]) {
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(wx, -wheelR, wheelR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.arc(wx, -wheelR, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(wx, -wheelR);
      ctx.lineTo(wx + Math.cos(this.wheelAngle) * 5, -wheelR + Math.sin(this.wheelAngle) * 5);
      ctx.stroke();
    }

    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.moveTo(-20, -14);
    ctx.lineTo(-4, -24);
    ctx.lineTo(14, -22);
    ctx.lineTo(22, -13);
    ctx.lineTo(10, -11);
    ctx.lineTo(-14, -10);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#18181B';
    this.roundRect(ctx, -14, -26, 18, 5, 2.5);
    ctx.fill();

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.moveTo(-6, -25);
    ctx.lineTo(4, -40);
    ctx.lineTo(11, -37);
    ctx.lineTo(4, -23);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(21, -18, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(6, -46, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(8, -49, 5.5, 4);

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
