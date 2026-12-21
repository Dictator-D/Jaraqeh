import type { EngineId, GameConfig, GamePalette } from '../types/app';
import { EDITORIAL_PALETTES } from '../data/initialData';

export type PromptLanguage = 'fa' | 'en';

export interface PreBuildOption {
  id: string;
  label: string;
  detail: string;
  configPatch: Partial<GameConfig>;
  summary: string;
}

export interface PreBuildQuestion {
  id: string;
  step: 1 | 2;
  category: 'gameplay' | 'style';
  title: string;
  subtitle: string;
  options: [PreBuildOption, PreBuildOption, PreBuildOption, PreBuildOption];
  skipLabel: string;
}

export interface PreBuildQuestionRequest {
  promptText: string;
  source: 'studio' | 'remix';
  engineId?: EngineId;
  gameTitle?: string;
}

export interface PreBuildQuestionResponse {
  language: PromptLanguage;
  questions: [PreBuildQuestion, PreBuildQuestion];
  providerName: string;
}

export interface PreBuildQuestionAdapter {
  name: string;
  generateQuestions(request: PreBuildQuestionRequest): Promise<PreBuildQuestionResponse>;
}

/**
 * Automatically detects whether the user's prompt is Persian or English.
 */
export function detectPromptLanguage(text: string): PromptLanguage {
  const persianMatches = text.match(/[\u0600-\u06FF]/g)?.length ?? 0;
  const latinMatches = text.match(/[a-zA-Z]/g)?.length ?? 0;
  if (persianMatches === 0 && latinMatches > 0) return 'en';
  if (persianMatches > 0 && persianMatches >= latinMatches * 0.4) return 'fa';
  return persianMatches > 0 ? 'fa' : 'en';
}

function getPalette(id: string): GamePalette {
  return EDITORIAL_PALETTES.find((p) => p.id === id) ?? EDITORIAL_PALETTES[0];
}

function buildGameplayOptionsFa(engineHint: string): [PreBuildOption, PreBuildOption, PreBuildOption, PreBuildOption] {
  if (engineHint === 'flux-pop') {
    return [
      {
        id: 'gp-asmr-flow',
        label: 'جریان آرام و کشسان',
        detail: 'حباب‌های بزرگ‌تر با ریتم نرم و فرصت بیشتر',
        configPatch: { speed: 0.82, difficulty: 0.78, objectScale: 1.2, extraGrace: true },
        summary: 'ریتم آرام حباب‌ها و فرصت بیشتر',
      },
      {
        id: 'gp-chain-combo',
        label: 'زنجیره کمبوی سریع',
        detail: 'پاداش بیشتر برای ترکاندن پیاپی هم‌رنگ‌ها',
        configPatch: { speed: 1.15, fastCombo: true, doublePoints: true },
        summary: 'کمبو سریع و امتیاز دوبرابر',
      },
      {
        id: 'gp-precision-pro',
        label: 'چالش دقیق و حرفه‌ای',
        detail: 'حباب‌های ریزتر با سرعت بالا و هیجان زیاد',
        configPatch: { speed: 1.32, difficulty: 1.35, objectScale: 0.85 },
        summary: 'حالت دقیق و پرسرعت',
      },
      {
        id: 'gp-float-pop',
        label: 'شناور و بی‌وزن',
        detail: 'حرکت نرم معلق در فضا با کنترل حساس',
        configPatch: { lowGravity: true, sensitivity: 1.18, extraGrace: true },
        summary: 'فیزیک بی‌وزن و کنترل نرم',
      },
    ];
  }

  if (engineHint === 'studio-stack') {
    return [
      {
        id: 'gp-steady-zen',
        label: 'چیدمان متعادل و آرام',
        detail: 'حرکت یکنواخت بلوک‌ها برای تمرکز عمیق',
        configPatch: { speed: 0.85, difficulty: 0.82, extraGrace: true },
        summary: 'چیدمان آرام و دقیق',
      },
      {
        id: 'gp-combo-tower',
        label: 'برج کمبو و امتیاز ۲ برابر',
        detail: 'پاداش مضاعف برای فرود کاملاً هم‌تراز',
        configPatch: { fastCombo: true, doublePoints: true, speed: 1.12 },
        summary: 'امتیاز ۲ برابر با فرود دقیق',
      },
      {
        id: 'gp-turbo-rise',
        label: 'صعود توربو و نفس‌گیر',
        detail: 'سرعت بالا و واکنش لحظه‌ای در طبقات بالا',
        configPatch: { speed: 1.36, difficulty: 1.32 },
        summary: 'سرعت بالا در چیدن طبقات',
      },
      {
        id: 'gp-wide-forgiveness',
        label: 'بلوک‌های عریض و بخشنده',
        detail: 'مقیاس بزرگ‌تر برای ساخت برج‌های بلندتر',
        configPatch: { objectScale: 1.22, difficulty: 0.85, extraGrace: true },
        summary: 'بلوک‌های بزرگ‌تر و آسان‌تر',
      },
    ];
  }

  if (engineHint === 'rooftop-hop') {
    return [
      {
        id: 'gp-low-grav',
        label: 'پرش بی‌وزن (جاذبه کم)',
        detail: 'معلق ماندن طولانی‌تر روی شکاف پشت‌بام‌ها',
        configPatch: { lowGravity: true, extraGrace: true, speed: 0.96 },
        summary: 'جاذبه سبک و فرود مطمئن',
      },
      {
        id: 'gp-nitro-run',
        label: 'دویدن پرشتاب و هیجانی',
        detail: 'سرعت بالا و واکنش تیز برای رکوردشکنی',
        configPatch: { speed: 1.34, sensitivity: 1.22, fastCombo: true },
        summary: 'دویدن توربو با حساسیت بالا',
      },
      {
        id: 'gp-big-obstacles',
        label: 'موانع درشت و تاکتیکی',
        detail: 'دید واضح‌تر موانع با زمان‌بندی دقیق پرش',
        configPatch: { objectScale: 1.22, difficulty: 1.12, doublePoints: true },
        summary: 'موانع بزرگ‌تر با امتیاز دوبرابر',
      },
      {
        id: 'gp-chill-cruise',
        label: 'ریتم روان و مبتدی‌پسند',
        detail: 'سرعت کنترل‌شده و جان اضافه برای تمرین',
        configPatch: { speed: 0.86, difficulty: 0.8, extraGrace: true },
        summary: 'سرعت متعادل و فرصت اضافه',
      },
    ];
  }

  if (engineHint === 'pocket-grid') {
    return [
      {
        id: 'gp-memory-calm',
        label: 'تمرکز و حافظه آرام',
        detail: 'فرصت بیشتر برای تشخیص الگوی کلیدها',
        configPatch: { speed: 0.84, difficulty: 0.82, extraGrace: true },
        summary: 'ریتم متمرکز با فرصت بیشتر',
      },
      {
        id: 'gp-reflex-burst',
        label: 'انفجار رفلکس سریع',
        detail: 'روشن‌شدن سریع خانه‌ها با امتیاز زنجیره‌ای',
        configPatch: { speed: 1.3, fastCombo: true, doublePoints: true },
        summary: 'رفلکس پرسرعت با کمبو',
      },
      {
        id: 'gp-tactile-snappy',
        label: 'واکنش لمسی بسیار تیز',
        detail: 'حساسیت بالا برای ثبت ضربه‌های پشت‌سرهم',
        configPatch: { sensitivity: 1.32, difficulty: 1.12 },
        summary: 'حساسیت لمسی تقویت‌شده',
      },
      {
        id: 'gp-pro-challenge',
        label: 'ماتریس سخت و حرفه‌ای',
        detail: 'فشار زمانی واقعی برای گیمرهای رفلکسی',
        configPatch: { speed: 1.38, difficulty: 1.4, extraGrace: false },
        summary: 'حالت رقابتی سخت',
      },
    ];
  }

  // Default / spark-bounce
  return [
    {
      id: 'gp-fast-arcade',
      label: 'آرکید پرشتاب و رفلکسی',
      detail: 'حرکت سریع‌تر توپ و کمبوی ضربه‌ای پی‌درپی',
      configPatch: { speed: 1.28, fastCombo: true, sensitivity: 1.18 },
      summary: 'سرعت آرکید بالا با کمبو سریع',
    },
    {
      id: 'gp-safe-big',
      label: 'کنترل راحت با راکت بزرگ‌تر',
      detail: 'مقیاس درشت‌تر و فرصت بیشتر در برخوردها',
      configPatch: { objectScale: 1.22, extraGrace: true, difficulty: 0.88 },
      summary: 'اندازه بزرگ‌تر و فرصت امن',
    },
    {
      id: 'gp-double-score',
      label: 'شکار رکورد و امتیاز ۲ برابر',
      detail: 'چالش متعادل با ضریب امتیاز دوبرابر روی ضربه‌ها',
      configPatch: { doublePoints: true, fastCombo: true, difficulty: 1.14 },
      summary: 'امتیاز ۲ برابر و کمبوی فعال',
    },
    {
      id: 'gp-low-grav-bounce',
      label: 'بازتاب نرم و بی‌وزن',
      detail: 'ریتم روان با جاذبه کم و کنترل دقیق انگشت',
      configPatch: { lowGravity: true, speed: 0.92, extraGrace: true },
      summary: 'فیزیک سبک و بازتاب نرم',
    },
  ];
}

function buildGameplayOptionsEn(engineHint: string): [PreBuildOption, PreBuildOption, PreBuildOption, PreBuildOption] {
  if (engineHint === 'flux-pop') {
    return [
      {
        id: 'gp-en-chill-pop',
        label: 'Soft & forgiving flow',
        detail: 'Larger orbs with a calmer pace and extra grace',
        configPatch: { speed: 0.82, difficulty: 0.78, objectScale: 1.2, extraGrace: true },
        summary: 'Calm orb rhythm with extra grace',
      },
      {
        id: 'gp-en-chain',
        label: 'Fast chain combos',
        detail: 'Higher multiplier for rapid color streaks',
        configPatch: { speed: 1.16, fastCombo: true, doublePoints: true },
        summary: 'Fast combo & double points',
      },
      {
        id: 'gp-en-precision',
        label: 'Tight precision challenge',
        detail: 'Smaller targets and faster spawn pressure',
        configPatch: { speed: 1.32, difficulty: 1.35, objectScale: 0.85 },
        summary: 'High-precision arcade speed',
      },
      {
        id: 'gp-en-float',
        label: 'Weightless drift physics',
        detail: 'Buoyant floating motion with responsive touch',
        configPatch: { lowGravity: true, sensitivity: 1.18, extraGrace: true },
        summary: 'Low-gravity drift physics',
      },
    ];
  }

  return [
    {
      id: 'gp-en-turbo',
      label: 'Turbo reflex pacing',
      detail: 'Faster motion, tighter reactions, rapid combos',
      configPatch: { speed: 1.28, fastCombo: true, sensitivity: 1.18 },
      summary: 'Turbo speed with fast combos',
    },
    {
      id: 'gp-en-generous',
      label: 'Generous & forgiving',
      detail: 'Larger interactive objects with extra grace margin',
      configPatch: { objectScale: 1.22, extraGrace: true, difficulty: 0.86 },
      summary: 'Larger scale & forgiving margin',
    },
    {
      id: 'gp-en-score-rush',
      label: 'Double-point score rush',
      detail: 'Balanced challenge tuned for high-score runs',
      configPatch: { doublePoints: true, fastCombo: true, difficulty: 1.15 },
      summary: 'Double points enabled',
    },
    {
      id: 'gp-en-floaty',
      label: 'Low-gravity float feel',
      detail: 'Airy hang-time with smooth controlled movement',
      configPatch: { lowGravity: true, speed: 0.92, extraGrace: true },
      summary: 'Low-gravity smooth motion',
    },
  ];
}

function buildStyleOptionsFa(): [PreBuildOption, PreBuildOption, PreBuildOption, PreBuildOption] {
  const obsidian = getPalette('spark-obsidian');
  const violet = getPalette('deep-violet');
  const matcha = getPalette('stack-matcha');
  const golden = getPalette('hop-golden');

  return [
    {
      id: 'st-obsidian',
      label: 'تیره مات و شفاف',
      detail: 'پس‌زمینه مشکی ذغالی با افکت صوتی دقیق',
      configPatch: { paletteId: obsidian.id, palette: obsidian, soundMood: 'crisp' },
      summary: 'تم تیره مات + صدای شفاف',
    },
    {
      id: 'st-violet',
      label: 'بنفش عمیق شبانه',
      detail: 'کنتراست لطیف با حال‌وهوای آرکید مدرن',
      configPatch: { paletteId: violet.id, palette: violet, soundMood: 'arcade' },
      summary: 'تم بنفش عمیق + صدای آرکید',
    },
    {
      id: 'st-matcha',
      label: 'سبز ماچا و ASMR',
      detail: 'فضای آرام، نرم و کم‌تنش برای تمرکز',
      configPatch: { paletteId: matcha.id, palette: matcha, soundMood: 'chill' },
      summary: 'تم ماچا + صدای آرام',
    },
    {
      id: 'st-golden',
      label: 'غروب گرم و پرانرژی',
      detail: 'طیف کهربایی گرم با ریتم صوتی کوبنده',
      configPatch: { paletteId: golden.id, palette: golden, soundMood: 'arcade' },
      summary: 'تم غروب گرم + ریتم پرانرژی',
    },
  ];
}

function buildStyleOptionsEn(): [PreBuildOption, PreBuildOption, PreBuildOption, PreBuildOption] {
  const obsidian = getPalette('spark-obsidian');
  const violet = getPalette('deep-violet');
  const matcha = getPalette('stack-matcha');
  const golden = getPalette('hop-golden');

  return [
    {
      id: 'st-en-obsidian',
      label: 'Matte obsidian & crisp audio',
      detail: 'High-contrast dark stage with clean tap feedback',
      configPatch: { paletteId: obsidian.id, palette: obsidian, soundMood: 'crisp' },
      summary: 'Obsidian theme + crisp audio',
    },
    {
      id: 'st-en-violet',
      label: 'Deep violet twilight',
      detail: 'Rich plum palette paired with punchy arcade sound',
      configPatch: { paletteId: violet.id, palette: violet, soundMood: 'arcade' },
      summary: 'Deep violet + arcade sound',
    },
    {
      id: 'st-en-matcha',
      label: 'Calm matcha & ASMR',
      detail: 'Low-fatigue sage tones with soft mellow tones',
      configPatch: { paletteId: matcha.id, palette: matcha, soundMood: 'chill' },
      summary: 'Matcha calm + chill ASMR audio',
    },
    {
      id: 'st-en-golden',
      label: 'Warm amber sunset',
      detail: 'Editorial warm contrast with lively rhythm audio',
      configPatch: { paletteId: golden.id, palette: golden, soundMood: 'arcade' },
      summary: 'Sunset warm + energetic audio',
    },
  ];
}

function inferEngineHint(promptText: string, explicitEngine?: EngineId): string {
  if (explicitEngine && explicitEngine !== 'custom-html') return explicitEngine;
  const t = promptText.toLowerCase();
  if (/(حباب|bubble|pop|asmr|نرم|اسلایم)/.test(t)) return 'flux-pop';
  if (/(برج|چیدن|stack|tower|بلوک)/.test(t)) return 'studio-stack';
  if (/(پرش|پشت‌بوم|hop|jump|roof|جاذبه)/.test(t)) return 'rooftop-hop';
  if (/(ماتریس|کلید|دکمه|grid|matrix|memory)/.test(t)) return 'pocket-grid';
  return 'spark-bounce';
}

export const localPreBuildQuestionAdapter: PreBuildQuestionAdapter = {
  name: 'jaraqeh-prebuild-qa-local-v4.3',
  async generateQuestions(request: PreBuildQuestionRequest): Promise<PreBuildQuestionResponse> {
    const language = detectPromptLanguage(request.promptText);
    const engineHint = inferEngineHint(request.promptText, request.engineId);
    const isRemix = request.source === 'remix';

    if (language === 'fa') {
      const targetText = request.gameTitle ? `«${request.gameTitle}»` : 'این بازی';
      const q1: PreBuildQuestion = {
        id: `q1-gameplay-${engineHint}`,
        step: 1,
        category: 'gameplay',
        title: isRemix
          ? `فیزیک و گیم‌پلی ${targetText} چطور تغییر کنه؟`
          : 'مکانیک و حس حرکت بازی چطور باشه؟',
        subtitle: 'یک گزینه انتخاب کن یا این مرحله رو رد کن',
        options: buildGameplayOptionsFa(engineHint),
        skipLabel: 'رد کردن',
      };
      const q2: PreBuildQuestion = {
        id: 'q2-style-mood',
        step: 2,
        category: 'style',
        title: 'فضای بصری و لحن صدا چطور باشه؟',
        subtitle: 'رنگ‌بندی و حس صوتی نسخه نهایی رو مشخص کن',
        options: buildStyleOptionsFa(),
        skipLabel: 'رد کردن',
      };
      return { language, questions: [q1, q2], providerName: this.name };
    }

    const targetEn = request.gameTitle ? `"${request.gameTitle}"` : 'this game';
    const q1: PreBuildQuestion = {
      id: `q1-gameplay-en-${engineHint}`,
      step: 1,
      category: 'gameplay',
      title: isRemix
        ? `How should ${targetEn} gameplay feel?`
        : 'What gameplay pace should we build?',
      subtitle: 'Pick one direction or skip to keep defaults',
      options: buildGameplayOptionsEn(engineHint),
      skipLabel: 'Skip',
    };
    const q2: PreBuildQuestion = {
      id: 'q2-style-mood-en',
      step: 2,
      category: 'style',
      title: 'Which visual & audio mood fits best?',
      subtitle: 'Choose palette tone and sound atmosphere',
      options: buildStyleOptionsEn(),
      skipLabel: 'Skip',
    };
    return { language, questions: [q1, q2], providerName: this.name };
  },
};

let activeAdapter: PreBuildQuestionAdapter = localPreBuildQuestionAdapter;

export function setPreBuildQuestionAdapter(adapter: PreBuildQuestionAdapter): void {
  activeAdapter = adapter;
}

export const preBuildQuestionService: PreBuildQuestionAdapter = {
  get name() {
    return activeAdapter.name;
  },
  generateQuestions(request: PreBuildQuestionRequest) {
    return activeAdapter.generateQuestions(request);
  },
};

export function applyPreBuildAnswers(
  baseConfig: GameConfig,
  selectedOptions: Array<PreBuildOption | null>
): { config: GameConfig; summaries: string[] } {
  const next: GameConfig = {
    ...baseConfig,
    palette: { ...baseConfig.palette },
  };
  const summaries: string[] = [];

  for (const opt of selectedOptions) {
    if (!opt) continue;
    Object.assign(next, opt.configPatch);
    if (opt.configPatch.palette) {
      next.palette = { ...opt.configPatch.palette };
    }
    summaries.push(opt.summary);
  }

  return { config: next, summaries };
}
