/**
 * Strongly-Typed Micro Event-Bus (ARCH-EVENT-BUS)
 * Decouples one-shot side effects (toasts, haptics, sound cues, score flashes)
 * from React prop drilling to eliminate unnecessary render cascades.
 */

export type SoundCue =
  | 'tick'
  | 'like'
  | 'copy'
  | 'bonus'
  | 'swipe'
  | 'gameover'
  | 'incinerate';

export interface AppEvents {
  toast: { message: string; durationMs?: number };
  haptic: number | number[];
  sound: SoundCue;
  scoreFlash: { gameId: string; score: number };
}

type Listener<T> = (payload: T) => void;

class MicroEventBus {
  private listeners = new Map<keyof AppEvents, Set<Listener<never>>>();

  public on<K extends keyof AppEvents>(event: K, listener: Listener<AppEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<never>);
    return () => {
      set?.delete(listener as Listener<never>);
    };
  }

  public emit<K extends keyof AppEvents>(event: K, payload: AppEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    set.forEach((fn) => {
      (fn as Listener<AppEvents[K]>)(payload);
    });
  }
}

export const eventBus = new MicroEventBus();
