/**
 * Rate-Limited Tactile Haptic Pattern Engine (ARCH-HAPTIC-ENGINE)
 * Feature-detected navigator.vibrate wrapper with 10-25ms crisp pulses
 * and a cooldown guard so rapid touch interactions never queue sluggishly.
 */

export type HapticPattern =
  | 'tap'
  | 'score'
  | 'combo'
  | 'pop'
  | 'success'
  | 'rubberBand'
  | 'ignite'
  | 'gameover';

const PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 10,
  score: 12,
  combo: 18,
  pop: 14,
  success: [12, 18, 22],
  rubberBand: [10, 14, 10],
  ignite: [14, 16, 25],
  gameover: [22, 26, 25],
};

const COOLDOWN_MS = 32;

class HapticService {
  private enabled = true;
  private lastFireTs = 0;

  public configure(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  public trigger(pattern: HapticPattern): void {
    this.vibrateRaw(PATTERNS[pattern]);
  }

  public vibrateRaw(pattern: number | number[] = 10): void {
    if (!this.enabled || !this.isSupported()) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastFireTs < COOLDOWN_MS) return;
    this.lastFireTs = now;
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore unsupported environments / permission blocks
    }
  }
}

export const hapticService = new HapticService();
