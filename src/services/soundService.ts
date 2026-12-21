import { eventBus, type SoundCue } from './eventBus';
import { hapticService } from './hapticService';

/**
 * Pre-Warmed Web Audio Graph & Voice-Stealing Pool (ARCH-AUDIO-VOICE-POOL)
 * - Single shared AudioContext unlocked on first user gesture.
 * - Master GainNode -> DynamicsCompressorNode -> destination.
 * - Pre-generated reusable white/pink noise AudioBuffers created once.
 * - Hard cap of 8 concurrent voices with oldest-voice stealing.
 * - Includes playIncinerateSound() ready for Phase Beta.
 */

const MAX_CONCURRENT_VOICES = 8;

interface ActiveVoice {
  stop: () => void;
  startedAt: number;
}

class SoundService {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private activeVoices: ActiveVoice[] = [];
  private enabled = true;
  private volume = 0.72;
  private hapticsEnabled = true;
  private mood: 'crisp' | 'chill' | 'arcade' = 'crisp';
  private busUnsubscribers: Array<() => void> = [];
  private unlockBound = false;

  constructor() {
    this.bindEventBus();
  }

  public setMood(mood: 'crisp' | 'chill' | 'arcade'): void {
    this.mood = mood;
  }

  public getMood(): 'crisp' | 'chill' | 'arcade' {
    return this.mood;
  }

  private bindEventBus(): void {
    if (this.busUnsubscribers.length > 0) return;
    this.busUnsubscribers.push(
      eventBus.on('haptic', (pattern) => this.haptic(pattern)),
      eventBus.on('sound', (cue) => this.playCue(cue))
    );
  }

  public bindUnlockListeners(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const unlock = () => {
      this.ensureContext();
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true, capture: true });
    window.addEventListener('touchstart', unlock, { once: true, passive: true, capture: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true, capture: true });
  }

  public configure(enabled: boolean, volume: number, hapticsEnabled: boolean): void {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
    this.hapticsEnabled = hapticsEnabled;
    hapticService.configure(hapticsEnabled);
    if (this.masterGain && this.ctx) {
      const target = this.enabled ? this.volume : 0;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public warmUp(): void {
    this.ensureContext();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.enabled ? this.volume : 0;

        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -16;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 6;
        this.compressor.attack.value = 0.005;
        this.compressor.release.value = 0.14;

        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);

        this.buildNoiseBuffers(this.ctx);
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private buildNoiseBuffers(ctx: AudioContext): void {
    const length = Math.floor(ctx.sampleRate * 0.65);

    const white = ctx.createBuffer(1, length, ctx.sampleRate);
    const wd = white.getChannelData(0);
    for (let i = 0; i < length; i++) {
      wd[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseBuffer = white;

    const pink = ctx.createBuffer(1, length, ctx.sampleRate);
    const pd = pink.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const wn = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + wn * 0.029;
      b1 = 0.985 * b1 + wn * 0.032;
      b2 = 0.950 * b2 + wn * 0.048;
      pd[i] = (b0 + b1 + b2 + wn * 0.18) * 1.4;
    }
    this.pinkNoiseBuffer = pink;
  }

  private registerVoice(node: AudioScheduledSourceNode, gain: GainNode, durationMs: number): void {
    if (this.activeVoices.length >= MAX_CONCURRENT_VOICES) {
      const oldest = this.activeVoices.shift();
      oldest?.stop();
    }
    const voice: ActiveVoice = {
      startedAt: performance.now(),
      stop: () => {
        try {
          node.stop();
          node.disconnect();
          gain.disconnect();
        } catch {
          // already stopped
        }
      },
    };
    this.activeVoices.push(voice);

    node.onended = () => {
      const idx = this.activeVoices.indexOf(voice);
      if (idx >= 0) this.activeVoices.splice(idx, 1);
      try {
        node.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };

    // Defensive cleanup guard
    if (durationMs > 0) {
      window.setTimeout(() => {
        const idx = this.activeVoices.indexOf(voice);
        if (idx >= 0) this.activeVoices.splice(idx, 1);
      }, durationMs + 80);
    }
  }

  public haptic(pattern: number | number[] = 8): void {
    if (!this.hapticsEnabled) return;
    hapticService.vibrateRaw(pattern);
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainLevel = 0.14,
    slideTo?: number
  ): void {
    if (!this.enabled || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const moodFreqMult = this.mood === 'chill' ? 0.84 : this.mood === 'arcade' ? 1.12 : 1;
    const resolvedType: OscillatorType =
      this.mood === 'chill' ? 'sine' : this.mood === 'arcade' && type === 'triangle' ? 'square' : type;
    osc.type = resolvedType;
    osc.frequency.setValueAtTime(freq * moodFreqMult, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo * moodFreqMult), now + duration);
    }
    const moodGainMult = this.mood === 'chill' ? 0.78 : this.mood === 'arcade' ? 0.95 : 1;
    const peak = Math.max(0.001, gainLevel * moodGainMult);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    this.registerVoice(osc, gain, duration * 1000);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playFilteredNoise(
    buffer: AudioBuffer | null,
    duration: number,
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
    gainLevel: number,
    q = 1.2
  ): void {
    if (!this.enabled || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !buffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), now + duration);
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, gainLevel), now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    this.registerVoice(src, gain, duration * 1000);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playCue(cue: SoundCue): void {
    switch (cue) {
      case 'tick':
        this.playTick();
        break;
      case 'like':
        this.playLike();
        break;
      case 'copy':
        this.playCopy();
        break;
      case 'bonus':
        this.playBonus();
        break;
      case 'swipe':
        this.playSwipe();
        break;
      case 'gameover':
        this.playGameOver();
        break;
      case 'incinerate':
        this.playIncinerateSound();
        break;
    }
  }

  public playTap(): void {
    this.tone(620, 0.04, 'triangle', 0.075, 420);
    hapticService.trigger('tap');
  }

  public playScore(combo = 1): void {
    const pitchBoost = Math.min(8, Math.max(0, combo - 1));
    const base = 440 * Math.pow(1.06, pitchBoost);
    this.tone(base, 0.09, 'triangle', 0.11, base * 1.25);
    hapticService.trigger(combo >= 3 ? 'combo' : 'score');
  }

  public playCombo(level: number): void {
    const scale = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, level - 1))];
    this.tone(freq, 0.11, 'sine', 0.11, freq * 1.18);
    window.setTimeout(() => this.tone(freq * 1.25, 0.13, 'triangle', 0.08), 42);
    hapticService.trigger('combo');
  }

  public playTick(): void {
    this.tone(760, 0.045, 'triangle', 0.07, 520);
    hapticService.trigger('tap');
  }

  public playToggle(on: boolean): void {
    this.tone(on ? 540 : 380, 0.06, 'sine', 0.08, on ? 720 : 290);
    hapticService.trigger('tap');
  }

  public playLike(): void {
    this.tone(520, 0.09, 'sine', 0.11, 880);
    window.setTimeout(() => this.tone(780, 0.12, 'triangle', 0.08, 1040), 45);
    hapticService.trigger('pop');
  }

  public playCopy(): void {
    this.tone(660, 0.08, 'sine', 0.09, 990);
    hapticService.trigger('score');
  }

  public playMechanicalClick(pitch = 1): void {
    this.tone(240 * pitch, 0.055, 'square', 0.07, 90);
    this.tone(680 * pitch, 0.035, 'triangle', 0.09, 320);
    hapticService.trigger('tap');
  }

  public playPentatonic(step: number): void {
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, step % scale.length))];
    this.tone(freq, 0.18, 'triangle', 0.13);
    this.tone(freq * 1.5, 0.14, 'sine', 0.05);
    hapticService.trigger(step > 2 ? 'combo' : 'tap');
  }

  public playDriftWhoosh(): void {
    this.playFilteredNoise(this.pinkNoiseBuffer, 0.14, 'bandpass', 620, 260, 0.06, 1.4);
  }

  public playIncinerateSound(): void {
    // Crackling ember flare + warm whoosh sweep
    this.playFilteredNoise(this.pinkNoiseBuffer, 0.48, 'lowpass', 1800, 180, 0.24, 0.9);
    this.playFilteredNoise(this.whiteNoiseBuffer, 0.30, 'bandpass', 2400, 900, 0.10, 2.2);
    this.tone(180, 0.36, 'sawtooth', 0.06, 62);
    hapticService.trigger('ignite');
  }

  public playCommentPop(): void {
    this.tone(480, 0.075, 'sine', 0.11, 860);
    window.setTimeout(() => this.tone(760, 0.09, 'triangle', 0.075, 1120), 42);
    hapticService.trigger('pop');
  }

  public playJump(): void {
    this.tone(220, 0.14, 'triangle', 0.11, 480);
    hapticService.trigger('tap');
  }

  public playBonus(): void {
    this.tone(587.33, 0.08, 'sine', 0.1);
    window.setTimeout(() => this.tone(880, 0.14, 'triangle', 0.11), 55);
    hapticService.trigger('success');
  }

  public playGameOver(): void {
    this.tone(310, 0.16, 'triangle', 0.12, 165);
    window.setTimeout(() => this.tone(190, 0.24, 'sine', 0.11, 105), 110);
    hapticService.trigger('gameover');
  }

  public playSwipe(): void {
    this.tone(320, 0.06, 'sine', 0.05, 510);
    hapticService.trigger('tap');
  }

  public dispose(): void {
    this.activeVoices.forEach((v) => v.stop());
    this.activeVoices = [];
    this.busUnsubscribers.forEach((u) => u());
    this.busUnsubscribers = [];
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
    this.compressor = null;
    this.whiteNoiseBuffer = null;
    this.pinkNoiseBuffer = null;
  }
}

export const soundService = new SoundService();
