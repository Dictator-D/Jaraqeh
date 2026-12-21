/**
 * Rate-Limited Tactile Haptic Pattern Engine (ARCH-HAPTIC-ENGINE)
 * Centralizes distinct vibration patterns with a 35ms cooldown guard
 * so rapid interactions never queue sluggishly on mobile devices.
 */

export type HapticPattern = 'tap' | 'pop' | 'success' | 'rubberBand' | 'ignite';

const PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 6,
  pop: [8, 18, 10],
  success: [10, 24, 14],
  rubberBand: [10, 14, 6],
  ignite: [14, 16, 26],
};

const COOLDOWN_MS = 35;

class HapticService {
  private enabled = true;
  private lastFireTs = 0;

  public configure(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public trigger(pattern: HapticPattern): void {
    this.vibrateRaw(PATTERNS[pattern]);
  }

  public vibrateRaw(pattern: number | number[] = 8): void {
    if (!this.enabled) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastFireTs < COOLDOWN_MS) return;
    this.lastFireTs = now;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // ignore unsupported environments
    }
  }
}

export const hapticService = new HapticService();
