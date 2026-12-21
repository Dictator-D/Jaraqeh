import type { EngineId, GameConfig } from '../types/app';
import { EDITORIAL_PALETTES, PALETTES_BY_ENGINE } from '../data/initialData';

export interface GameDiagnosis {
  hasIssues: boolean;
  issues: string[];
  severity: 'ok' | 'warning' | 'error';
}

const isFiniteNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

/**
 * Inspects a game's config and engine pairing for invalid numbers, broken palettes,
 * extreme physics ranges, or unsafe values before preview/play.
 */
export function validateAndDiagnoseGame(
  config: GameConfig | null | undefined,
  engineId: EngineId
): GameDiagnosis {
  const issues: string[] = [];
  let severity: GameDiagnosis['severity'] = 'ok';

  if (!config) {
    return {
      hasIssues: true,
      issues: ['تنظیمات بازی بارگذاری نشده است'],
      severity: 'error',
    };
  }

  if (!isFiniteNum(config.speed) || config.speed < 0.6 || config.speed > 1.6) {
    issues.push('سرعت بازی خارج از بازه مجاز است');
    severity = 'error';
  } else if (config.speed > 1.45 || config.speed < 0.7) {
    issues.push('سرعت بسیار شدید است و ممکن است کنترل را سخت کند');
    if (severity === 'ok') severity = 'warning';
  }

  if (!isFiniteNum(config.difficulty) || config.difficulty < 0.6 || config.difficulty > 1.6) {
    issues.push('سطح سختی بازی نامعتبر است');
    severity = 'error';
  } else if (config.difficulty > 1.48) {
    issues.push('سختی روی حداکثر تنظیم شده و بالانس نیست');
    if (severity === 'ok') severity = 'warning';
  }

  if (!isFiniteNum(config.sensitivity) || config.sensitivity < 0.6 || config.sensitivity > 1.6) {
    issues.push('حساسیت لمسی نامعتبر است');
    severity = 'error';
  }

  if (config.objectScale !== undefined) {
    if (!isFiniteNum(config.objectScale) || config.objectScale < 0.7 || config.objectScale > 1.45) {
      issues.push('اندازه آبجکت‌ها خارج از محدوده استاندارد است');
      severity = 'error';
    }
  }

  if (!isFiniteNum(config.hueShift) || config.hueShift < -60 || config.hueShift > 60) {
    issues.push('شیفت طیف رنگ نامعتبر است');
    if (severity === 'ok') severity = 'warning';
  }

  if (!config.palette || !config.palette.bg || !config.palette.primary || !config.palette.surface) {
    issues.push('پالت رنگی ناقص است و نیاز به بازسازی دارد');
    severity = 'error';
  }

  if (engineId === 'custom-html') {
    issues.push('موتور قدیمی شناسایی شد؛ برای ثبات کامل به موتور داخلی منتقل شود');
    if (severity === 'ok') severity = 'warning';
  }

  return {
    hasIssues: issues.length > 0,
    issues,
    severity,
  };
}

/**
 * Safely repairs any invalid, extreme, or missing game configuration field
 * and restores a clean playable baseline without throwing.
 */
export function sanitizeAndFixConfig(
  config: GameConfig | null | undefined,
  engineId: EngineId
): { config: GameConfig; fixes: string[] } {
  const fallbackPalette =
    (engineId !== 'custom-html' ? PALETTES_BY_ENGINE[engineId]?.[0] : undefined) ??
    EDITORIAL_PALETTES[0];

  const base: GameConfig = config
    ? { ...config, palette: config.palette ? { ...config.palette } : { ...fallbackPalette } }
    : {
        speed: 1,
        difficulty: 1,
        sensitivity: 1.05,
        hueShift: 0,
        paletteId: fallbackPalette.id,
        palette: { ...fallbackPalette },
        objectScale: 1,
        soundMood: 'crisp',
        extraGrace: true,
      };

  const fixes: string[] = [];

  if (!isFiniteNum(base.speed) || base.speed < 0.72 || base.speed > 1.38) {
    base.speed = 1.0;
    fixes.push('سرعت روی ۱.۰x تنظیم و بالانس شد');
  }
  if (!isFiniteNum(base.difficulty) || base.difficulty < 0.72 || base.difficulty > 1.38) {
    base.difficulty = 1.0;
    fixes.push('سختی بازی متعادل شد');
  }
  if (!isFiniteNum(base.sensitivity) || base.sensitivity < 0.8 || base.sensitivity > 1.45) {
    base.sensitivity = 1.05;
    fixes.push('حساسیت لمسی اصلاح شد');
  }
  if (!isFiniteNum(base.hueShift) || base.hueShift < -45 || base.hueShift > 45) {
    base.hueShift = 0;
    fixes.push('طیف رنگ بازنشانی شد');
  }
  if (!isFiniteNum(base.objectScale) || base.objectScale < 0.85 || base.objectScale > 1.28) {
    base.objectScale = 1.0;
    fixes.push('اندازه آبجکت‌ها استاندارد شد');
  }
  if (!base.palette || !base.palette.bg || !base.palette.primary || !base.palette.surface) {
    base.palette = { ...fallbackPalette };
    base.paletteId = fallbackPalette.id;
    fixes.push('پالت رنگی سالم جایگزین شد');
  }
  if (base.soundMood !== 'crisp' && base.soundMood !== 'chill' && base.soundMood !== 'arcade') {
    base.soundMood = 'crisp';
    fixes.push('تنظیم صدا بازیابی شد');
  }
  if (!base.extraGrace) {
    base.extraGrace = true;
    fixes.push('حاشیه امن فعال شد');
  }

  if (fixes.length === 0) {
    fixes.push('بررسی کامل انجام شد؛ تنظیمات سالم و آماده اجرا هستند');
  }

  return { config: base, fixes };
}
