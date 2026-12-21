import type { EngineId, GameConfig, GameItem, GamePalette } from '../types/app';
import { EDITORIAL_PALETTES, PALETTES_BY_ENGINE } from '../data/initialData';

export type SoundMood = 'crisp' | 'chill' | 'arcade';
export type InteractionMode = 'tap' | 'swipe' | 'reflex';

export interface PromptMutationResult {
  config: GameConfig;
  changes: string[];
  matchedAny: boolean;
}

export interface StudioGenerationResult {
  title: string;
  caption: string;
  engineId: Exclude<EngineId, 'custom-html'>;
  posterVariant: string;
  category: GameItem['category'];
  config: GameConfig;
  changes: string[];
}

export interface DecodedRemixPayload {
  gameId: string;
  title: string;
  config: GameConfig;
}

/**
 * Modular provider interface so an optional remote Gemini API backend
 * can be plugged in later without changing Studio or Remix UI code.
 */
export interface PromptAiProvider {
  name: string;
  mutate(prompt: string, baseConfig: GameConfig, engineId: EngineId): Promise<PromptMutationResult>;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

const PERSIAN_TO_LATIN_DIGITS = (input: string) =>
  input.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

function findPaletteByHint(hint: 'violet' | 'dark' | 'green' | 'blue' | 'sunset' | 'paper'): GamePalette | null {
  switch (hint) {
    case 'violet':
      return EDITORIAL_PALETTES.find((p) => p.id === 'deep-violet') ?? null;
    case 'dark':
      return EDITORIAL_PALETTES.find((p) => p.id === 'spark-obsidian') ?? null;
    case 'green':
      return EDITORIAL_PALETTES.find((p) => p.id === 'stack-matcha') ?? null;
    case 'blue':
      return EDITORIAL_PALETTES.find((p) => p.id === 'pocket-blueprint') ?? null;
    case 'sunset':
      return EDITORIAL_PALETTES.find((p) => p.id === 'hop-golden') ?? null;
    case 'paper':
      return EDITORIAL_PALETTES.find((p) => p.id === 'stack-paper') ?? null;
  }
}

/**
 * Deterministic Client-Side Bilingual (Persian + English) Prompt Mutator
 * Runs 100% locally on GitHub Pages with zero API keys required.
 */
export function parseRemixPrompt(
  rawPrompt: string,
  baseConfig: GameConfig,
  engineId: EngineId
): PromptMutationResult {
  const normalized = PERSIAN_TO_LATIN_DIGITS(rawPrompt).trim().toLowerCase();
  const next: GameConfig = {
    ...baseConfig,
    palette: { ...baseConfig.palette },
  };
  const changes: string[] = [];

  if (!normalized) {
    return { config: next, changes, matchedAny: false };
  }

  // --- Speed controls ---
  const doubleSpeed =
    /(2\s*x|2\s*برابر|دو\s*برابر|خیلی\s*سریع|فوق\s*سریع|توربو|super\s*fast|double\s*speed|turbo|hyper)/.test(
      normalized
    );
  const faster = /(سریع|تند|بالاتر|fast|faster|speed\s*up|quick|rush)/.test(normalized);
  const slower = /(آروم|آرام|کند|آهسته|ریلکس|چیل|ملایم|slow|slower|relax|chill|calm|zen)/.test(
    normalized
  );

  if (doubleSpeed) {
    next.speed = clamp(Number(Math.max(baseConfig.speed * 1.45, 1.5).toFixed(2)), 0.6, 1.6);
    changes.push(`سرعت روی ${next.speed.toFixed(2)}x (توربو)`);
  } else if (faster && !slower) {
    next.speed = clamp(Number((baseConfig.speed + 0.25).toFixed(2)), 0.6, 1.6);
    changes.push(`سرعت افزایش یافت (${next.speed.toFixed(2)}x)`);
  } else if (slower && !faster) {
    next.speed = clamp(Number((baseConfig.speed - 0.28).toFixed(2)), 0.6, 1.6);
    changes.push(`سرعت آرام‌تر شد (${next.speed.toFixed(2)}x)`);
  }

  // --- Difficulty controls ---
  const insane = /(دیوانه|وحشی|کابوس|مرگبار|غیرممکن|insane|crazy|extreme|nightmare|brutal)/.test(
    normalized
  );
  const harder = /(سخت|چالش|حرفه‌ای|hard|harder|tough|pro|difficult)/.test(normalized);
  const easier = /(آسون|آسان|ساده|مبتدی|راحت|easy|easier|simple|forgiving|soft)/.test(normalized);

  if (insane) {
    next.difficulty = 1.6;
    next.speed = clamp(Math.max(next.speed, 1.42), 0.6, 1.6);
    next.fastCombo = true;
    changes.push('حالت دیوانه‌وار (سختی ۱.۶x + کمبو سریع)');
  } else if (harder && !easier) {
    next.difficulty = clamp(Number((baseConfig.difficulty + 0.28).toFixed(2)), 0.6, 1.6);
    changes.push(`سختی بیشتر شد (${next.difficulty.toFixed(2)}x)`);
  } else if (easier && !harder) {
    next.difficulty = clamp(Number((baseConfig.difficulty - 0.28).toFixed(2)), 0.6, 1.6);
    next.extraGrace = true;
    changes.push(`سختی کمتر شد + فرصت بیشتر`);
  }

  // --- Gravity ---
  if (/(جاذبه\s*کم|بی‌وزن|فضایی|ماه|سبک|low\s*gravity|moon|float|zero\s*g|feather)/.test(normalized)) {
    next.lowGravity = true;
    changes.push('جاذبه کم فعال شد');
  } else if (/(جاذبه\s*زیاد|سنگین|عادی|heavy\s*gravity|normal\s*gravity)/.test(normalized)) {
    next.lowGravity = false;
    changes.push('جاذبه استاندارد شد');
  }

  // --- Object size ---
  if (/(بزرگ|درشت|پهن|ضخیم|giant|bigger|large|huge|wide|thicker)/.test(normalized)) {
    next.objectScale = clamp(Number(((baseConfig.objectScale ?? 1) + 0.24).toFixed(2)), 0.75, 1.4);
    changes.push(`اندازه آبجکت‌ها بزرگ‌تر (${Math.round(next.objectScale * 100)}٪)`);
  } else if (/(کوچک|ریز|باریک|ظریف|small|smaller|tiny|mini|narrow)/.test(normalized)) {
    next.objectScale = clamp(Number(((baseConfig.objectScale ?? 1) - 0.2).toFixed(2)), 0.75, 1.4);
    changes.push(`اندازه آبجکت‌ها کوچک‌تر (${Math.round(next.objectScale * 100)}٪)`);
  }

  // --- Scoring & powers ---
  if (/(امتیاز\s*(2|دو)\s*برابر|ضریب\s*2|double\s*(point|score)|2x\s*score)/.test(normalized)) {
    next.doublePoints = true;
    changes.push('امتیاز ۲ برابر فعال شد');
  }
  if (/(کمبو|زنجیره|combo|streak|chain)/.test(normalized)) {
    next.fastCombo = true;
    changes.push('کمبو سریع فعال شد');
  }
  if (/(جان\s*بیشتر|فرصت\s*بیشتر|extra\s*life|extra\s*grace|shield|safe)/.test(normalized)) {
    next.extraGrace = true;
    changes.push('فرصت و جان بیشتر فعال شد');
  }

  // --- Sensitivity ---
  if (/(حساسیت\s*بالا|تیزتر|واکنش\s*سریع|sensitive|snappy|responsive)/.test(normalized)) {
    next.sensitivity = clamp(Number((baseConfig.sensitivity + 0.25).toFixed(2)), 0.6, 1.6);
    changes.push(`حساسیت کنترل بالاتر (${next.sensitivity.toFixed(2)}x)`);
  }

  // --- Color themes / palettes ---
  let paletteHit: GamePalette | null = null;
  if (/(بنفش|یاسی|ارغوانی|purple|violet|plum|lavender)/.test(normalized)) {
    paletteHit = findPaletteByHint('violet');
  } else if (/(تیره|شب|تاریک|مشکی|سیاه|dark|night|obsidian|black)/.test(normalized)) {
    paletteHit = findPaletteByHint('dark');
  } else if (/(سبز|ماچا|نعنا|طبیعت|green|matcha|mint|forest)/.test(normalized)) {
    paletteHit = findPaletteByHint('green');
  } else if (/(آبی|سرد|اقیانوس|blue|ocean|sky|ice)/.test(normalized)) {
    paletteHit = findPaletteByHint('blue');
  } else if (/(غروب|نارنجی|گرم|طلایی|orange|sunset|warm|gold|amber)/.test(normalized)) {
    paletteHit = findPaletteByHint('sunset');
  } else if (/(روشن|کاغذ|مینیمال|سفید|paper|light|minimal|swiss|white)/.test(normalized)) {
    paletteHit = findPaletteByHint('paper');
  }

  if (paletteHit) {
    next.paletteId = paletteHit.id;
    next.palette = paletteHit;
    changes.push(`پالت رنگی: ${paletteHit.label}`);
  } else {
    // Allow subtle hue shift keyword
    const enginePalettes = PALETTES_BY_ENGINE[engineId];
    if (/(رنگ\s*عوض|تصادفی|رندوم|random\s*color|new\s*theme)/.test(normalized) && enginePalettes.length > 0) {
      const alt = enginePalettes.find((p) => p.id !== baseConfig.paletteId) ?? enginePalettes[0];
      next.paletteId = alt.id;
      next.palette = alt;
      changes.push(`پالت رنگی جدید: ${alt.label}`);
    }
  }

  // --- Audio mood ---
  if (/(asmr|ریلکس|آرام|نرم|صدا\s*آروم|soft\s*sound|calm\s*audio|chill)/.test(normalized)) {
    next.soundMood = 'chill';
    changes.push('افکت صوتی: نرم و ASMR');
  } else if (/(آرکید|رترو|هیجان|بمب|arcade|retro|punchy|energetic)/.test(normalized)) {
    next.soundMood = 'arcade';
    changes.push('افکت صوتی: آرکید پرانرژی');
  } else if (/(شفاف|تک|تمیز|crisp|clean\s*audio)/.test(normalized)) {
    next.soundMood = 'crisp';
    changes.push('افکت صوتی: شفاف و دقیق');
  }

  return {
    config: next,
    changes,
    matchedAny: changes.length > 0,
  };
}

/**
 * Generates a ready-to-play game from a free-text prompt + selected interaction mode
 * using the internal verified game engines (zero fragile generated HTML).
 */
export function createGameFromPrompt(
  rawPrompt: string,
  interactionMode: InteractionMode
): StudioGenerationResult {
  const text = PERSIAN_TO_LATIN_DIGITS(rawPrompt).trim().toLowerCase();

  let engineId: Exclude<EngineId, 'custom-html'> = 'spark-bounce';
  let posterVariant = 'spark-neon';
  let category: GameItem['category'] = 'آرکید';

  if (/(حباب|اسلایم|نرم|asmr|رنگ|پازل|bubble|pop|calm|relax|zen|art|هنر)/.test(text)) {
    engineId = 'flux-pop';
    posterVariant = 'flux-aurora';
    category = 'پازل';
  } else if (/(برج|چیدن|طبقه|بلوک|کاغذ|stack|tower|block|balance)/.test(text)) {
    engineId = 'studio-stack';
    posterVariant = 'stack-paper';
    category = 'رفلکس';
  } else if (/(دکمه|کنسول|شبکه|ماتریس|کلید|grid|button|memory|matrix)/.test(text)) {
    engineId = 'pocket-grid';
    posterVariant = 'pocket-lavender';
    category = 'پازل';
  } else if (/(پرش|پشت‌بوم|موتور|غروب|جاذبه|jump|hop|roof|bike|gravity)/.test(text)) {
    engineId = 'rooftop-hop';
    posterVariant = 'hop-golden';
    category = 'آرکید';
  } else if (interactionMode === 'swipe') {
    engineId = 'spark-bounce';
    posterVariant = 'spark-neon';
    category = 'آرکید';
  } else if (interactionMode === 'tap') {
    engineId = 'flux-pop';
    posterVariant = 'flux-aurora';
    category = 'پازل';
  } else {
    engineId = 'studio-stack';
    posterVariant = 'stack-paper';
    category = 'رفلکس';
  }

  const basePalette = PALETTES_BY_ENGINE[engineId][0] ?? EDITORIAL_PALETTES[0];
  const baseConfig: GameConfig = {
    speed: 1,
    difficulty: 1,
    sensitivity: 1.05,
    hueShift: 0,
    paletteId: basePalette.id,
    palette: basePalette,
    objectScale: 1,
    soundMood: 'crisp',
    interactionMode,
    extraGrace: true,
  };

  const mutation = parseRemixPrompt(rawPrompt, baseConfig, engineId);
  const title = rawPrompt.trim() ? rawPrompt.trim().slice(0, 26) : 'ساخته جدید جرقه';
  const caption =
    rawPrompt.trim() ||
    `ساخته شده در استودیو جرقه با تعامل ${
      interactionMode === 'swipe' ? 'سوایپ' : interactionMode === 'tap' ? 'تپ' : 'رفلکس'
    }`;

  return {
    title,
    caption,
    engineId,
    posterVariant,
    category,
    config: mutation.config,
    changes: mutation.changes.length > 0 ? mutation.changes : ['بالانس استاندارد و آماده بازی'],
  };
}

/**
 * Quick "Fix / اصلاح" auto-balancer: normalizes extreme speeds, difficulty, or tiny scales
 * so any user-created or remixed game remains smooth, fair, and bug-free.
 */
export function autoFixConfig(config: GameConfig): { config: GameConfig; changes: string[] } {
  const next: GameConfig = { ...config, palette: { ...config.palette } };
  const changes: string[] = [];

  if (next.speed > 1.35 || next.speed < 0.72) {
    next.speed = 1.0;
    changes.push('سرعت روی ۱.۰x بالانس شد');
  }
  if (next.difficulty > 1.35 || next.difficulty < 0.72) {
    next.difficulty = 1.0;
    changes.push('سختی متعادل شد');
  }
  if (next.sensitivity < 0.85 || next.sensitivity > 1.45) {
    next.sensitivity = 1.05;
    changes.push('حساسیت لمسی اصلاح شد');
  }
  if (next.objectScale !== undefined && (next.objectScale < 0.85 || next.objectScale > 1.25)) {
    next.objectScale = 1.0;
    changes.push('اندازه آبجکت‌ها استاندارد شد');
  }
  if (!next.extraGrace) {
    next.extraGrace = true;
    changes.push('حاشیه امن (Extra Grace) فعال شد');
  }
  if (changes.length === 0) {
    changes.push('همه پارامترها کاملاً سالم و متعادل هستند');
  }

  return { config: next, changes };
}

/**
 * Encodes a remix configuration into a shareable GitHub Pages-compatible URL hash (#remix=...).
 */
export function encodeRemixShareUrl(gameId: string, title: string, config: GameConfig): string {
  const compact = {
    g: gameId,
    t: title.slice(0, 40),
    s: config.speed,
    d: config.difficulty,
    k: config.sensitivity,
    h: config.hueShift,
    p: config.paletteId,
    o: config.objectScale ?? 1,
    m: config.soundMood ?? 'crisp',
    dp: config.doublePoints ? 1 : 0,
    eg: config.extraGrace ? 1 : 0,
    fc: config.fastCombo ? 1 : 0,
    lg: config.lowGravity ? 1 : 0,
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const baseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://dictator-d.github.io/Jaraqeh/';
  return `${baseUrl}#remix=${b64}`;
}

export function decodeRemixFromUrl(): DecodedRemixPayload | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  const match = hash.match(/remix=([A-Za-z0-9\-_]+)/);
  if (!match) return null;

  try {
    const b64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (b64.length % 4)) % 4;
    const bin = atob(b64 + '='.repeat(padLen));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const data = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;

    const gameId = typeof data.g === 'string' ? data.g : '';
    if (!gameId) return null;
    const paletteId = typeof data.p === 'string' ? data.p : EDITORIAL_PALETTES[0].id;
    const palette = EDITORIAL_PALETTES.find((p) => p.id === paletteId) ?? EDITORIAL_PALETTES[0];

    const config: GameConfig = {
      speed: clamp(Number(data.s) || 1, 0.6, 1.6),
      difficulty: clamp(Number(data.d) || 1, 0.6, 1.6),
      sensitivity: clamp(Number(data.k) || 1, 0.6, 1.6),
      hueShift: clamp(Number(data.h) || 0, -45, 45),
      paletteId: palette.id,
      palette,
      objectScale: clamp(Number(data.o) || 1, 0.75, 1.4),
      soundMood:
        data.m === 'chill' || data.m === 'arcade' || data.m === 'crisp' ? data.m : 'crisp',
      doublePoints: data.dp === 1,
      extraGrace: data.eg === 1,
      fastCombo: data.fc === 1,
      lowGravity: data.lg === 1,
    };

    return {
      gameId,
      title: typeof data.t === 'string' && data.t.trim() ? data.t.trim() : 'ریمیکس اشتراکی',
      config,
    };
  } catch {
    return null;
  }
}

/**
 * Default local provider conforming to PromptAiProvider (ready for future Gemini swap).
 */
export const localPromptProvider: PromptAiProvider = {
  name: 'jaraqeh-local-mutator-v4',
  async mutate(prompt, baseConfig, engineId) {
    return parseRemixPrompt(prompt, baseConfig, engineId);
  },
};
