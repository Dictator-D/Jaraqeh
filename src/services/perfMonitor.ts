/**
 * Zero-Overhead Lock-Free Performance Telemetry & Adaptive Thermal Governor
 * (ARCH-TELEMETRY-RING + ARCH-ADAPTIVE-THERMAL)
 * Uses pre-allocated Float32Array(120) ring buffer. Zero timers or loops when disabled.
 */

export interface LagSpikeEntry {
  id: number;
  timestamp: number;
  context: string;
  ms: number;
  kind: 'frame' | 'transition' | 'thermal';
  hint: string;
}

export interface PerfSnapshot {
  enabled: boolean;
  fps: number;
  avgFps: number;
  onePercentLowFps: number;
  lastFrameMs: number;
  avgFrameMs: number;
  p95FrameMs: number;
  maxFrameMs: number;
  droppedFrames: number;
  activeContext: string;
  activeContextLabel: string;
  activeTaskCount: number;
  lastCanvasGameId: string;
  lastCanvasDrawMs: number;
  avgCanvasDrawMs: number;
  lastTabSwitchMs: number;
  sampleCount: number;
  thermalState: 'full' | 'adaptive';
  dprCap: number;
  particleScale: number;
  spikes: LagSpikeEntry[];
  topCulprit: string | null;
  frameHistory: number[];
}

const BUFFER_SIZE = 120;
const MAX_SPIKES = 14;
const THERMAL_THRESHOLD_FPS = 42;
const THERMAL_TRIGGER_MS = 2500;
const BASE_DPR_CAP = 1.5;
const ADAPTIVE_DPR_CAP = 1.15;

function inferHint(contextLabel: string, kind: 'frame' | 'transition' | 'thermal'): string {
  if (kind === 'thermal') {
    return 'کاهش خودکار وضوح رندر و ذرات تزئینی برای پایداری ۶۰ فریم';
  }
  if (kind === 'transition') {
    return 'بررسی لایه شیشه‌ای یا حجم کامپوننت‌های تب مقصد';
  }
  if (contextLabel.includes('شیت')) {
    return 'بررسی لایه شیشه‌ای هم‌زمان یا بازطراحی چیدمان شیت';
  }
  if (contextLabel.includes('سوختن')) {
    return 'بررسی تراکم ذرات آتش و دود در انیمیشن حذف';
  }
  if (contextLabel.includes('فید')) {
    return 'بررسی فشار رندر بوم بازی یا لایه HUD';
  }
  return 'بررسی عملیات هم‌زمان در ترد اصلی';
}

class PerfMonitor {
  private enabled = false;
  private frameDeltas = new Float32Array(BUFFER_SIZE);
  private writeCursor = 0;
  private sampleCount = 0;
  private droppedFrames = 0;
  private lastFrameMs = 16.6;
  private maxFrameMs = 0;
  private activeContext = 'feed';
  private activeContextLabel = 'فید';
  private lastCanvasGameId = 'none';
  private lastCanvasDrawMs = 0;
  private canvasDrawSum = 0;
  private canvasDrawCount = 0;
  private tabSwitchStarts = new Map<string, number>();
  private lastTabSwitchMs = 0;
  private sortScratch = new Float32Array(BUFFER_SIZE);
  private getTaskCount: () => number = () => 0;

  // Spike ring log
  private spikes: LagSpikeEntry[] = [];
  private nextSpikeId = 1;
  private lastSpikeRecordTs = 0;

  // Adaptive Thermal Governor (ARCH-ADAPTIVE-THERMAL)
  private thermalState: 'full' | 'adaptive' = 'full';
  private lowFpsAccumMs = 0;
  private rollingWindowSum = 0;
  private rollingWindowCount = 0;

  public bindTaskCountProvider(fn: () => number): void {
    this.getTaskCount = fn;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setActiveContext(key: string, persianLabel?: string): void {
    this.activeContext = key;
    if (persianLabel) {
      this.activeContextLabel = persianLabel;
    } else {
      switch (key) {
        case 'feed':
          this.activeContextLabel = 'فید';
          break;
        case 'explore':
          this.activeContextLabel = 'کاوش';
          break;
        case 'drafts':
          this.activeContextLabel = 'ساخته‌ها';
          break;
        case 'profile':
          this.activeContextLabel = 'پروفایل';
          break;
        default:
          this.activeContextLabel = key;
      }
    }
  }

  public getDprCap(): number {
    return this.thermalState === 'adaptive' ? ADAPTIVE_DPR_CAP : BASE_DPR_CAP;
  }

  public getParticleScale(): number {
    return this.thermalState === 'adaptive' ? 0.75 : 1;
  }

  public getThermalState(): 'full' | 'adaptive' {
    return this.thermalState;
  }

  private pushSpike(kind: 'frame' | 'transition' | 'thermal', ms: number, context = this.activeContextLabel): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (kind === 'frame' && now - this.lastSpikeRecordTs < 450) return;
    if (kind === 'frame') this.lastSpikeRecordTs = now;

    this.spikes.unshift({
      id: this.nextSpikeId++,
      timestamp: Date.now(),
      context,
      ms: Number(ms.toFixed(1)),
      kind,
      hint: inferHint(context, kind),
    });
    if (this.spikes.length > MAX_SPIKES) {
      this.spikes.length = MAX_SPIKES;
    }
  }

  public recordFrameDelta(dtMs: number): void {
    if (!this.enabled) return;
    if (dtMs <= 0 || dtMs > 500) return;

    this.lastFrameMs = dtMs;
    if (dtMs > this.maxFrameMs) this.maxFrameMs = dtMs;

    this.frameDeltas[this.writeCursor] = dtMs;
    this.writeCursor = (this.writeCursor + 1) % BUFFER_SIZE;
    if (this.sampleCount < BUFFER_SIZE) this.sampleCount += 1;
    if (dtMs > 24) this.droppedFrames += 1;
    if (dtMs > 28) {
      this.pushSpike('frame', dtMs);
    }

    // Adaptive Thermal Governor check
    this.rollingWindowSum += dtMs;
    this.rollingWindowCount += 1;
    if (this.rollingWindowCount >= 15) {
      const avgDt = this.rollingWindowSum / this.rollingWindowCount;
      const rollingFps = avgDt > 0 ? 1000 / avgDt : 60;
      const windowDuration = this.rollingWindowSum;
      this.rollingWindowSum = 0;
      this.rollingWindowCount = 0;

      if (rollingFps < THERMAL_THRESHOLD_FPS) {
        this.lowFpsAccumMs += windowDuration;
        if (this.thermalState === 'full' && this.lowFpsAccumMs >= THERMAL_TRIGGER_MS) {
          this.thermalState = 'adaptive';
          this.pushSpike('thermal', avgDt, `تنظیم هوشمند · ${this.activeContextLabel}`);
        }
      } else {
        this.lowFpsAccumMs = Math.max(0, this.lowFpsAccumMs - windowDuration * 0.5);
      }
    }
  }

  public recordCanvasDraw(gameId: string, ms: number): void {
    if (!this.enabled) return;
    this.lastCanvasGameId = gameId;
    this.lastCanvasDrawMs = ms;
    this.canvasDrawSum += ms;
    this.canvasDrawCount += 1;
  }

  public markTabSwitchStart(tab: string): void {
    if (!this.enabled || typeof performance === 'undefined') return;
    this.tabSwitchStarts.set(tab, performance.now());
  }

  public markTabSwitchEnd(tab: string): void {
    if (!this.enabled || typeof performance === 'undefined') return;
    const start = this.tabSwitchStarts.get(tab);
    if (start !== undefined) {
      const elapsed = Math.max(0, performance.now() - start);
      this.lastTabSwitchMs = elapsed;
      this.tabSwitchStarts.delete(tab);
      if (elapsed > 45) {
        this.pushSpike('transition', elapsed, `سوییچ تب ${this.activeContextLabel}`);
      }
    }
  }

  public reset(): void {
    this.frameDeltas.fill(0);
    this.writeCursor = 0;
    this.sampleCount = 0;
    this.droppedFrames = 0;
    this.lastFrameMs = 16.6;
    this.maxFrameMs = 0;
    this.lastCanvasDrawMs = 0;
    this.canvasDrawSum = 0;
    this.canvasDrawCount = 0;
    this.lastTabSwitchMs = 0;
    this.tabSwitchStarts.clear();
    this.spikes = [];
    this.thermalState = 'full';
    this.lowFpsAccumMs = 0;
    this.rollingWindowSum = 0;
    this.rollingWindowCount = 0;
  }

  public getSnapshot(): PerfSnapshot {
    const count = this.sampleCount;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const val = this.frameDeltas[i];
      sum += val;
      this.sortScratch[i] = val;
    }

    const avgFrameMs = count > 0 ? sum / count : 16.6;
    const avgFps = count > 0 && avgFrameMs > 0 ? Math.min(120, Math.round(1000 / avgFrameMs)) : 60;
    const instantFps = this.lastFrameMs > 0 ? Math.min(120, Math.round(1000 / this.lastFrameMs)) : 60;

    let p95FrameMs = 0;
    let onePercentLowFps = 60;
    if (count > 0) {
      const slice = this.sortScratch.subarray(0, count);
      slice.sort();
      const idx95 = Math.min(count - 1, Math.floor(count * 0.95));
      p95FrameMs = slice[idx95];
      const idx99 = Math.min(count - 1, Math.floor(count * 0.99));
      const p99Ms = slice[idx99];
      onePercentLowFps = p99Ms > 0 ? Math.min(120, Math.round(1000 / p99Ms)) : 60;
    }

    // Identify top lag culprit context
    let topCulprit: string | null = null;
    if (this.spikes.length > 0) {
      const tally = new Map<string, number>();
      for (let i = 0; i < this.spikes.length; i++) {
        const s = this.spikes[i];
        if (s.kind === 'thermal') continue;
        tally.set(s.context, (tally.get(s.context) ?? 0) + s.ms);
      }
      let bestScore = 0;
      tally.forEach((score, ctx) => {
        if (score > bestScore) {
          bestScore = score;
          topCulprit = ctx;
        }
      });
    }

    const history: number[] = [];
    for (let i = 0; i < count; i++) {
      const idx = (this.writeCursor - count + i + BUFFER_SIZE) % BUFFER_SIZE;
      history.push(Number(this.frameDeltas[idx].toFixed(1)));
    }

    return {
      enabled: this.enabled,
      fps: instantFps,
      avgFps,
      onePercentLowFps,
      lastFrameMs: Number(this.lastFrameMs.toFixed(1)),
      avgFrameMs: Number(avgFrameMs.toFixed(2)),
      p95FrameMs: Number(p95FrameMs.toFixed(2)),
      maxFrameMs: Number(this.maxFrameMs.toFixed(1)),
      droppedFrames: this.droppedFrames,
      activeContext: this.activeContext,
      activeContextLabel: this.activeContextLabel,
      activeTaskCount: this.getTaskCount(),
      lastCanvasGameId: this.lastCanvasGameId,
      lastCanvasDrawMs: Number(this.lastCanvasDrawMs.toFixed(2)),
      avgCanvasDrawMs:
        this.canvasDrawCount > 0
          ? Number((this.canvasDrawSum / this.canvasDrawCount).toFixed(2))
          : 0,
      lastTabSwitchMs: Number(this.lastTabSwitchMs.toFixed(2)),
      sampleCount: count,
      thermalState: this.thermalState,
      dprCap: this.getDprCap(),
      particleScale: this.getParticleScale(),
      spikes: [...this.spikes],
      topCulprit,
      frameHistory: history,
    };
  }

  public formatDiagnosticReport(): string {
    const s = this.getSnapshot();
    const lines = [
      'jaraqeh Performance Diagnostic Report',
      `Active Context: ${s.activeContextLabel} (${s.activeContext}) | rAF Tasks: ${s.activeTaskCount}`,
      `Instant FPS: ${s.fps} | Avg FPS: ${s.avgFps} | 1% Low: ${s.onePercentLowFps}`,
      `Frame Time: last=${s.lastFrameMs}ms avg=${s.avgFrameMs}ms p95=${s.p95FrameMs}ms max=${s.maxFrameMs}ms | Drops: ${s.droppedFrames}`,
      `Canvas (${s.lastCanvasGameId}): last=${s.lastCanvasDrawMs}ms avg=${s.avgCanvasDrawMs}ms`,
      `Last Tab Switch: ${s.lastTabSwitchMs}ms | Samples: ${s.sampleCount}/120`,
      `Thermal Governor: ${s.thermalState === 'adaptive' ? 'Adaptive (DPR 1.15 / Particles 75%)' : 'Full (DPR 1.5 / Particles 100%)'}`,
    ];
    if (s.topCulprit) {
      lines.push(`Top Culprit: ${s.topCulprit}`);
    }
    if (s.spikes.length > 0) {
      lines.push('--- Recent Lag Spikes ---');
      for (const sp of s.spikes) {
        lines.push(`[${sp.kind}] ${sp.context} (${sp.ms}ms) -> ${sp.hint}`);
      }
    } else {
      lines.push('No lag spikes recorded.');
    }
    return lines.join('\n');
  }
}

export const perfMonitor = new PerfMonitor();
