/**
 * Zero-Overhead Lock-Free Adaptive Performance Telemetry & Thermal Governor
 * (ARCH-TELEMETRY-RING + ARCH-ADAPTIVE-THERMAL)
 * Adapts dropped-frame, spike, and thermal thresholds dynamically to the
 * user's real display refresh rate (60Hz, 90Hz, 120Hz, 144Hz+).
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
  detectedRefreshHz: number;
  targetFrameMs: number;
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
const THERMAL_TRIGGER_MS = 2500;
const BASE_DPR_CAP = 1.5;
const ADAPTIVE_DPR_CAP = 1.15;
const REFRESH_BUCKETS = [60, 75, 90, 120, 144, 165, 240];

function snapRefreshHz(rawHz: number): number {
  let closest = 60;
  let bestDiff = Infinity;
  for (let i = 0; i < REFRESH_BUCKETS.length; i++) {
    const bucket = REFRESH_BUCKETS[i];
    const diff = Math.abs(bucket - rawHz);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = bucket;
    }
  }
  return closest;
}

function inferHint(contextLabel: string, kind: 'frame' | 'transition' | 'thermal'): string {
  if (kind === 'thermal') {
    return 'کاهش خودکار وضوح رندر و ذرات تزئینی برای پایداری نرخ نوسازی نمایشگر';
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

  // Dynamic Display Refresh Rate Estimator (median-based to prevent jitter spikes latching 60Hz -> 120Hz)
  private detectedRefreshHz = 60;
  private cadenceSamples = new Float32Array(48);
  private cadenceScratch = new Float32Array(48);
  private cadenceCursor = 0;
  private cadenceCount = 0;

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

  public getDetectedRefreshHz(): number {
    return this.detectedRefreshHz;
  }

  public getTargetFrameMs(): number {
    return 1000 / this.detectedRefreshHz;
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

  private updateRefreshEstimate(dtMs: number): void {
    // Realistic display cadence window (ignore sub-4ms catchup bursts & long pauses)
    if (dtMs < 4.5 || dtMs > 24) return;

    this.cadenceSamples[this.cadenceCursor] = dtMs;
    this.cadenceCursor = (this.cadenceCursor + 1) % this.cadenceSamples.length;
    if (this.cadenceCount < this.cadenceSamples.length) {
      this.cadenceCount += 1;
    }

    // Require a solid sample window before updating Hz, using median to reject single-frame jitter
    if (this.cadenceCount >= 24 && this.cadenceCursor % 12 === 0) {
      for (let i = 0; i < this.cadenceCount; i++) {
        this.cadenceScratch[i] = this.cadenceSamples[i];
      }
      const slice = this.cadenceScratch.subarray(0, this.cadenceCount);
      slice.sort();
      const medianDt = slice[Math.floor(this.cadenceCount * 0.5)];
      if (medianDt > 0) {
        const rawHz = 1000 / medianDt;
        // Treat anything around 52-68fps strictly as 60Hz (prevents false 75/90/120 spikes)
        this.detectedRefreshHz = rawHz < 72 ? 60 : snapRefreshHz(rawHz);
      }
    }
  }

  public recordFrameDelta(dtMs: number): void {
    // Always refine refresh rate lightly even before spikes trigger
    if (!this.enabled) return;
    if (dtMs <= 0 || dtMs > 500) return;

    this.updateRefreshEstimate(dtMs);

    const targetMs = this.getTargetFrameMs();
    const dropThresholdMs = Math.max(targetMs * 1.48, targetMs + 4.5);
    const spikeThresholdMs = Math.max(targetMs * 1.85, targetMs + 8.5);
    const thermalThresholdFps = this.detectedRefreshHz * 0.7;

    this.lastFrameMs = dtMs;
    if (dtMs > this.maxFrameMs) this.maxFrameMs = dtMs;

    this.frameDeltas[this.writeCursor] = dtMs;
    this.writeCursor = (this.writeCursor + 1) % BUFFER_SIZE;
    if (this.sampleCount < BUFFER_SIZE) this.sampleCount += 1;
    if (dtMs > dropThresholdMs) this.droppedFrames += 1;
    if (dtMs > spikeThresholdMs) {
      this.pushSpike('frame', dtMs);
    }

    // Adaptive Thermal Governor check relative to display's real refresh rate
    this.rollingWindowSum += dtMs;
    this.rollingWindowCount += 1;
    const windowSize = this.detectedRefreshHz >= 90 ? 24 : 15;
    if (this.rollingWindowCount >= windowSize) {
      const avgDt = this.rollingWindowSum / this.rollingWindowCount;
      const rollingFps = avgDt > 0 ? 1000 / avgDt : this.detectedRefreshHz;
      const windowDuration = this.rollingWindowSum;
      this.rollingWindowSum = 0;
      this.rollingWindowCount = 0;

      if (rollingFps < thermalThresholdFps) {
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
      const transitionLimit = Math.max(36, this.getTargetFrameMs() * 2.8);
      if (elapsed > transitionLimit) {
        this.pushSpike('transition', elapsed, `سوییچ تب ${this.activeContextLabel}`);
      }
    }
  }

  public reset(): void {
    this.frameDeltas.fill(0);
    this.writeCursor = 0;
    this.sampleCount = 0;
    this.droppedFrames = 0;
    this.lastFrameMs = this.getTargetFrameMs();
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
    const targetMs = this.getTargetFrameMs();
    const count = this.sampleCount;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const val = this.frameDeltas[i];
      sum += val;
      this.sortScratch[i] = val;
    }

    const avgFrameMs = count > 0 ? sum / count : targetMs;
    const avgFps = count > 0 && avgFrameMs > 0 ? Math.min(240, Math.round(1000 / avgFrameMs)) : this.detectedRefreshHz;
    const instantFps = this.lastFrameMs > 0 ? Math.min(240, Math.round(1000 / this.lastFrameMs)) : this.detectedRefreshHz;

    let p95FrameMs = 0;
    let onePercentLowFps = this.detectedRefreshHz;
    if (count > 0) {
      const slice = this.sortScratch.subarray(0, count);
      slice.sort();
      const idx95 = Math.min(count - 1, Math.floor(count * 0.95));
      p95FrameMs = slice[idx95];
      const idx99 = Math.min(count - 1, Math.floor(count * 0.99));
      const p99Ms = slice[idx99];
      onePercentLowFps = p99Ms > 0 ? Math.min(240, Math.round(1000 / p99Ms)) : this.detectedRefreshHz;
    }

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
      detectedRefreshHz: this.detectedRefreshHz,
      targetFrameMs: Number(targetMs.toFixed(2)),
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
      'jaraqeh Performance Diagnostic Report (V3.9)',
      `Display Target: ${s.detectedRefreshHz}Hz (${s.targetFrameMs}ms)`,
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
