/**
 * Centralized Master Frame Scheduler (ARCH-FRAME-SCHEDULER)
 * Single priority-ordered rAF heartbeat shared across all Canvas engines and animations.
 * Automatically halts completely when zero tasks are registered or document.hidden is true.
 */

export type FramePhase = 'input' | 'simulation' | 'render' | 'telemetry';

export type FrameTaskCallback = (now: number, rawDt: number) => void;

interface ScheduledTask {
  id: string;
  phase: FramePhase;
  priority: number;
  callback: FrameTaskCallback;
}

const PHASE_ORDER: Record<FramePhase, number> = {
  input: 0,
  simulation: 100,
  render: 200,
  telemetry: 300,
};

class MasterFrameScheduler {
  private tasks = new Map<string, ScheduledTask>();
  private ordered: ScheduledTask[] = [];
  private orderDirty = false;
  private rafId: number | null = null;
  private lastTs = 0;
  private running = false;
  private visibilityBound = false;
  private abortController: AbortController | null = null;
  private onFrameCallback: ((rawDtMs: number) => void) | null = null;

  constructor() {
    this.ensureVisibilityListener();
  }

  private ensureVisibilityListener(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.abortController = new AbortController();
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          this.stopLoop();
        } else if (this.tasks.size > 0) {
          this.startLoop();
        }
      },
      { signal: this.abortController.signal }
    );
    this.visibilityBound = true;
  }

  public setTelemetryHook(fn: ((rawDtMs: number) => void) | null): void {
    this.onFrameCallback = fn;
  }

  public registerTask(
    id: string,
    phaseOrPriority: FramePhase | number,
    callback: FrameTaskCallback,
    subPriority = 0
  ): () => void {
    this.ensureVisibilityListener();
    const phase: FramePhase =
      typeof phaseOrPriority === 'string' ? phaseOrPriority : 'render';
    const priority =
      typeof phaseOrPriority === 'number'
        ? phaseOrPriority
        : PHASE_ORDER[phase] + subPriority;

    this.tasks.set(id, { id, phase, priority, callback });
    this.orderDirty = true;

    if (typeof document === 'undefined' || !document.hidden) {
      this.startLoop();
    }

    return () => {
      this.unregisterTask(id);
    };
  }

  public unregisterTask(id: string): void {
    if (!this.tasks.delete(id)) return;
    this.orderDirty = true;
    if (this.tasks.size === 0) {
      this.stopLoop();
    }
  }

  public getActiveTaskCount(): number {
    return this.tasks.size;
  }

  public getActiveTaskIds(): string[] {
    return Array.from(this.tasks.keys());
  }

  private rebuildOrder(): void {
    this.ordered = Array.from(this.tasks.values()).sort((a, b) => a.priority - b.priority);
    this.orderDirty = false;
  }

  private startLoop(): void {
    if (this.running || this.tasks.size === 0) return;
    if (typeof requestAnimationFrame === 'undefined') return;
    this.running = true;
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    this.running = false;
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private tick = (now: number): void => {
    this.rafId = null;
    if (!this.running || (typeof document !== 'undefined' && document.hidden)) {
      this.running = false;
      return;
    }

    const rawDtMs = Math.max(0, now - this.lastTs);
    const rawDt = Math.min(rawDtMs / 1000, 0.05);
    this.lastTs = now;

    if (this.onFrameCallback) {
      this.onFrameCallback(rawDtMs);
    }

    if (this.orderDirty) {
      this.rebuildOrder();
    }

    const snapshot = this.ordered;
    for (let i = 0; i < snapshot.length; i++) {
      const task = snapshot[i];
      if (this.tasks.has(task.id)) {
        task.callback(now, rawDt);
      }
    }

    if (this.tasks.size > 0 && this.running) {
      this.rafId = requestAnimationFrame(this.tick);
    } else {
      this.running = false;
    }
  };

  public dispose(): void {
    this.stopLoop();
    this.tasks.clear();
    this.ordered = [];
    this.abortController?.abort();
    this.abortController = null;
    this.visibilityBound = false;
  }
}

export const frameScheduler = new MasterFrameScheduler();
