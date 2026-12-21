import type { EngineId, GameConfig } from '../types/app';
import { parseRemixPrompt } from './promptMutator';

export interface RemixPromptRequest {
  gameId: string;
  gameTitle: string;
  engineId: EngineId;
  currentConfig: GameConfig;
  promptText: string;
}

export interface RemixPromptResponse {
  nextConfig: GameConfig;
  changes: string[];
  matchedAny: boolean;
  targetTag: string;
  providerName: string;
}

/**
 * Backend-ready async adapter interface for Remix Prompt commands.
 * Swap `activeRemixPromptAdapter` with a real API client in the future
 * without changing a single line inside TweakRemixSheet UI.
 */
export interface RemixPromptAdapter {
  name: string;
  execute(request: RemixPromptRequest): Promise<RemixPromptResponse>;
}

/**
 * Formats a clean persistent game reference tag (e.g. "توپ جرقه" -> "@توپ-جرقه").
 */
export function formatGameHandleTag(title: string): string {
  const clean = title
    .trim()
    .replace(/\s*\(ریمیکس\)\s*$/g, '')
    .replace(/[^\p{L}\p{N}\s\-_]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
  return `@${clean || 'بازی'}`;
}

/**
 * Game-specific quick prompt suggestions tailored to each engine's real mechanics.
 */
export function getQuickPromptsForGame(engineId: EngineId): string[] {
  switch (engineId) {
    case 'spark-bounce':
      return [
        'سرعت توپ ۲ برابر شه',
        'راکت و توپ بزرگ‌تر شن',
        'تمش بنفش تیره شه',
        'کمبو سریع و امتیاز دوبرابر',
        'سخت‌تر و دیوانه‌وار شه',
        'صدا آروم و ASMR شه',
      ];
    case 'flux-pop':
      return [
        'حباب‌ها بزرگ‌تر شن',
        'آروم و ریلکس ASMR شه',
        'تمش بنفش تیره شه',
        'سرعت ۲ برابر شه',
        'کمبو سریع‌تر پر شه',
        'سخت‌تر و چالشی شه',
      ];
    case 'pocket-grid':
      return [
        'سرعت موج‌ها ۲ برابر شه',
        'آسون‌تر با فرصت بیشتر',
        'تمش آبی مهندسی شه',
        'حساسیت لمس بالاتر شه',
        'سخت‌تر و دیوانه‌وار شه',
        'صدای آرکید پرانرژی',
      ];
    case 'studio-stack':
      return [
        'آروم و ریلکس شه',
        'تمش سبز ماچا شه',
        'کمبو سریع و امتیاز دوبرابر',
        'سرعت ۲ برابر شه',
        'سخت‌تر و حرفه‌ای شه',
        'تمش بنفش تیره شه',
      ];
    case 'rooftop-hop':
    default:
      return [
        'جاذبه کم شه',
        'موانع بزرگ‌تر شن',
        'سرعت ۲ برابر شه',
        'تمش غروب نارنجی شه',
        'سخت‌تر و دیوانه‌وار شه',
        'جان و فرصت بیشتر',
      ];
  }
}

/**
 * Default local client-side adapter (zero API keys, instant deterministic mutations).
 */
export const localRemixPromptAdapter: RemixPromptAdapter = {
  name: 'jaraqeh-local-adapter-v4.1',
  async execute(request: RemixPromptRequest): Promise<RemixPromptResponse> {
    const targetTag = formatGameHandleTag(request.gameTitle);
    const result = parseRemixPrompt(
      request.promptText,
      request.currentConfig,
      request.engineId
    );

    const prefixedChanges = result.matchedAny
      ? result.changes
      : [`دستور روی ${targetTag} شناسایی نشد؛ مثلاً بنویس «سرعت ۲ برابر شه» یا «تمش بنفش تیره شه»`];

    return {
      nextConfig: result.config,
      changes: prefixedChanges,
      matchedAny: result.matchedAny,
      targetTag,
      providerName: this.name,
    };
  },
};

let activeAdapter: RemixPromptAdapter = localRemixPromptAdapter;

export function setRemixPromptAdapter(adapter: RemixPromptAdapter): void {
  activeAdapter = adapter;
}

export function getRemixPromptAdapter(): RemixPromptAdapter {
  return activeAdapter;
}

export const remixPromptAdapter: RemixPromptAdapter = {
  get name() {
    return activeAdapter.name;
  },
  execute(request: RemixPromptRequest) {
    return activeAdapter.execute(request);
  },
};
