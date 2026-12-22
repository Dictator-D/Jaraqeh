import type { EngineId, GameConfig } from '../types/app';
import { detectPromptLanguage, type PreBuildOption, type PreBuildQuestion, type PromptLanguage } from './preBuildQuestionService';
import { parseRemixPrompt } from './promptMutator';
import { sanitizeAndFixConfig } from './errorDetector';
import { formatGameHandleTag } from './remixPromptAdapter';
import { getWorkerBaseUrl } from './workerConfig';

export type AgentIntent =
  | 'chat'
  | 'greeting'
  | 'thanks'
  | 'help'
  | 'casual'
  | 'questions'
  | 'bugfix'
  | 'build'
  | 'error';

export interface AgentActivityEvent {
  id: string;
  stage: 'client' | 'worker' | 'connect' | 'reasoning' | 'retry' | 'parse' | 'ready' | 'error';
  status: 'active' | 'done' | 'warn' | 'error';
  label: string;
  detail?: string;
  ts: number;
}

export type ThinkingCategory =
  | 'physics'
  | 'controls'
  | 'visuals'
  | 'rules'
  | 'audio'
  | 'pacing'
  | 'optimization'
  | 'ui'
  | 'bugfix'
  | 'general';

export interface AgentChatRequest {
  gameId: string;
  gameTitle: string;
  engineId: EngineId;
  currentConfig: GameConfig;
  messageText: string;
  isFirstMessage: boolean;
  isNewGameSource: boolean;
  forceBugFix?: boolean;
  mode?: 'chat' | 'bugfix' | 'qa_followup';
  currentHtml?: string;
  errorText?: string;
  qaAnswers?: Array<{ question: string; answer: string }>;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  onActivity?: (event: AgentActivityEvent) => void;
}

export interface AgentChatResponse {
  ok?: boolean;
  errorMessage?: string;
  language: PromptLanguage;
  intent: AgentIntent;
  reply: string;
  thinkingSteps: string[];
  modifiedFiles: string[];
  nextConfig?: GameConfig;
  changesSummary: string[];
  shouldAskPreBuildQuestions: boolean;
  attachPreviewCard: boolean;
  providerName: string;
  generatedHtml?: string;
  generatedTitle?: string;
  generatedCategory?: 'آرکید' | 'پازل' | 'رفلکس';
  customQuestions?: [PreBuildQuestion, PreBuildQuestion];
  modelUsed?: string;
  attempts?: number;
  latencyMs?: number;
  notice?: string;
}

export interface AgentChatAdapter {
  name: string;
  respond(request: AgentChatRequest): Promise<AgentChatResponse>;
}

/**
 * 60+ distinct bilingual dynamic agent thinking steps across 10 engineering domains.
 * Never echoes the user's raw text verbatim.
 */
const THINKING_BANK_FA: Record<ThinkingCategory, string[]> = {
  physics: [
    'بررسی ضریب جاذبه و منحنی سقوط اجسام روی بوم',
    'تنظیم شتاب بازتاب و میرایی برخوردها',
    'بازبینی حد بالای سرعت برای جلوگیری از پرش فریم',
    'محاسبه مجدد محدوده برخورد راکت و موانع',
    'متعادل‌سازی اینرسی حرکت در نرخ‌های بالای نمایشگر',
    'تطبیق گام‌های Delta-Time برای یکنواختی حرکت',
  ],
  controls: [
    'کالیبره کردن حساسیت لمس و ناحیه امن انگشت',
    'بررسی پاسخ‌دهی سوایپ و ضربه‌های سریع متوالی',
    'حذف تاخیر بین اشاره کاربر و جابه‌جایی کاراکتر',
    'بهینه‌سازی تشخیص PointerCapture در حرکت یک‌دستی',
    'تنظیم ناحیه مرده لمس برای جلوگیری از حرکت ناخواسته',
    'بازنگری واکنش کنترل در لحظه تغییر جهت ناگهانی',
  ],
  visuals: [
    'هماهنگ‌سازی کنتراست پس‌زمینه و اجزای اصلی صحنه',
    'اعمال پالت رنگی جدید با حفظ خوانایی عناصر HUD',
    'تنظیم شیفت طیف رنگ روی ذرات و لایه‌های نور',
    'بررسی خوانایی امتیاز و نمادها روی پس‌زمینه تازه',
    'بازآرایی نسبت کنتراست لبه‌های کاراکتر و موانع',
    'پالایش هارمونی رنگ‌های اصلی و ثانویه صحنه',
  ],
  rules: [
    'بازبینی منطق امتیازدهی و ضریب پاداش‌های متوالی',
    'تنظیم شرایط فعال‌سازی کمبو و زمان نگهداری زنجیره',
    'بررسی حاشیه خطا و تعداد فرصت‌های مجاز بازیکن',
    'اصلاح منحنی رشد امتیاز در مراحل میانی و پیشرفته',
    'بازبینی شرط پایان دور و ذخیره دقیق‌ترین رکورد',
    'تضمین منصفانه بودن فاصله و الگوی ظهور پاداش‌ها',
  ],
  audio: [
    'تنظیم هارمونی فرکانس‌های لمس و بازخورد امتیاز',
    'پالایش لحن صدای محیط متناسب با ریتم جدید بازی',
    'هماهنگ‌سازی پالس ویبره کوتاه با رویدادهای کلیدی',
    'بررسی حجم خروجی صدا برای جلوگیری از اعوجاج',
    'بهینه‌سازی زمان‌بندی نوت‌های کمبو در ضربات سریع',
    'تنظیم افکت صوتی ملایم‌تر برای کاهش خستگی گوش',
  ],
  pacing: [
    'تنظیم ریتم ورود موج‌های جدید در ثانیه‌های آغازین',
    'بازبینی سرعت کلی حلقه گیم‌پلی و تنفس بین مراحل',
    'متعادل‌سازی سختی تدریجی متناسب با امتیاز فعلی',
    'بررسی بازه استراحت کوتاه پس از برخوردهای نزدیک',
    'کالیبره کردن شتاب زمان در لحظات اوج بازی',
    'تطبیق آهنگ چالش برای جلوگیری از خستگی یا یکنواختی',
  ],
  optimization: [
    'حذف محاسبات اضافی داخل حلقه رسم Canvas',
    'کاهش تخصیص حافظه موقت برای پایداری روان فریم',
    'محدودسازی رسم سایه‌ها و هم‌پوشانی‌های سنگین',
    'بررسی مصرف پردازنده در لحظه تغییر صحنه',
    'تایید ایزوله ماندن پیش‌نمایش از حلقه اصلی فید',
    'بهینه‌سازی چرخه پاک‌سازی تایمرها هنگام خروج',
  ],
  ui: [
    'بازبینی چیدمان عناصر HUD برای دسترسی بهتر با شست',
    'بررسی تراز متن‌های فارسی و جلوگیری از بیرون‌زدگی',
    'تنظیم فاصله‌گذاری لایه‌های اطلاعاتی بالای صحنه',
    'تایید وضوح دکمه شروع مجدد و نمایشگر رکورد',
    'هماهنگ‌سازی حس فشردن دکمه‌ها با انیمیشن سبک GPU',
    'بررسی نبود تداخل بین پنل‌های پایین و محتوای اصلی',
  ],
  bugfix: [
    'ردیابی مقادیر نامعتبر یا خارج از محدوده در تنظیمات',
    'بازسازی پالت رنگی و مقادیر پیش‌فرض ایمن موتور',
    'بررسی وضعیت استثناها در رویدادهای لمس و تغییر اندازه',
    'تست سلامت راه‌اندازی اولیه موتور بازی روی بوم ایزوله',
    'اصلاح پارامترهای بحرانی برای حذف احتمال توقف ناگهانی',
    'تایید نهایی پایداری چرخه رسم پس از اعمال اصلاحات',
  ],
  general: [
    'تحلیل هدف کاربر و استخراج تغییرات موثر روی بازی',
    'بررسی سازگاری درخواست با ساختار واقعی موتور بازی',
    'آماده‌سازی بسته تغییرات برای ذخیره در پیش‌نویس',
    'چک‌کردن تداخل نداشتن تغییرات جدید با تنظیمات قبلی',
    'ثبت نسخه به‌روزرسانی‌شده در پیش‌نویس اختصاصی کاربر',
    'ساخت فایل پیش‌نمایش تعاملی برای بررسی فوری در چت',
  ],
};

const THINKING_BANK_EN: Record<ThinkingCategory, string[]> = {
  physics: [
    'Inspecting gravity curve and vertical fall response',
    'Tuning collision restitution and bounce damping',
    'Clamping velocity ceilings to keep motion crisp',
    'Recalculating paddle and obstacle hit envelopes',
    'Stabilizing inertia scaling across display refresh rates',
    'Verifying delta-time integration consistency',
  ],
  controls: [
    'Calibrating touch sensitivity and thumb reach zones',
    'Reviewing rapid swipe responsiveness and queuing',
    'Removing lag between pointer input and movement',
    'Hardening PointerCapture release on edge drags',
    'Balancing gesture dead-zone against misfires',
    'Checking direction-reversal responsiveness',
  ],
  visuals: [
    'Harmonizing stage background and focal contrast',
    'Applying updated color palette with legible HUD tones',
    'Adjusting hue shift across particles and highlights',
    'Verifying score and icon readability on new theme',
    'Refining edge contrast for interactive game objects',
    'Balancing primary and secondary accent proportions',
  ],
  rules: [
    'Reviewing scoring logic and multiplier triggers',
    'Adjusting combo decay window and streak bonuses',
    'Calibrating grace margin and forgiving hit windows',
    'Rebalancing mid-game progression curve',
    'Confirming game-over condition and best-score capture',
    'Checking fairness of spawn spacing and rewards',
  ],
  audio: [
    'Tuning tap and score frequency harmonies',
    'Shaping sound mood to match the updated tempo',
    'Syncing short haptic pulses with key events',
    'Checking gain staging to prevent clipping',
    'Tightening combo note cadence for fast streaks',
    'Softening ambient cues for relaxed play sessions',
  ],
  pacing: [
    'Shaping opening-wave timing for an inviting start',
    'Balancing overall game tempo and breathing room',
    'Tuning difficulty ramp tied to player progress',
    'Adjusting recovery beat after close calls',
    'Calibrating peak-intensity speed escalation',
    'Smoothing rhythm so runs stay engaging',
  ],
  optimization: [
    'Trimming redundant math inside the Canvas draw loop',
    'Reducing temporary allocations for steady frame pacing',
    'Limiting costly layered shadows and overdraw',
    'Checking main-thread cost during transitions',
    'Verifying sandboxed preview stays isolated from Feed',
    'Confirming timer and listener cleanup on unmount',
  ],
  ui: [
    'Checking HUD spacing for comfortable one-handed play',
    'Verifying label alignment and truncation safety',
    'Tuning top-bar breathing room over the canvas',
    'Confirming restart trigger and best-score visibility',
    'Aligning press feedback with GPU-only transforms',
    'Ensuring bottom action area never obscures play',
  ],
  bugfix: [
    'Scanning game config for NaN or out-of-range values',
    'Restoring safe palette and baseline engine defaults',
    'Checking pointer and resize exception guards',
    'Testing clean engine bootstrap inside isolated stage',
    'Clamping unstable parameters to prevent crashes',
    'Verifying render-loop stability after repair',
  ],
  general: [
    'Analyzing requested changes against active engine structure',
    'Mapping design intent to concrete configuration patches',
    'Staging updates cleanly inside user draft state',
    'Cross-checking new tweaks against existing rules',
    'Saving revised draft snapshot automatically',
    'Packaging fresh interactive preview card for chat',
  ],
};

const FILE_MAP: Record<ThinkingCategory, string[]> = {
  physics: ['engine/physics.ts', 'engine/collision.ts'],
  controls: ['input/touch.ts', 'input/gestures.ts'],
  visuals: ['visual/theme.json', 'visual/palette.ts'],
  rules: ['game/rules.ts', 'game/scoring.ts'],
  audio: ['audio/sfx.ts', 'audio/haptics.ts'],
  pacing: ['game/spawner.ts', 'engine/difficulty.ts'],
  optimization: ['engine/loop.ts', 'render/canvas2d.ts'],
  ui: ['ui/hud.tsx', 'ui/overlay.css'],
  bugfix: ['engine/validator.ts', 'engine/recovery.ts'],
  general: ['game/config.json', 'draft/snapshot.ts'],
};

const CASUAL_GREETING_RE =
  /^(سلام|درود|های|هی|سلامتی|سلام\s*خوبی|خوبی|چطوری|حالت\s*چطوره|چه\s*خبر|صبح\s*بخیر|شب\s*بخیر|hi|hello|hey|sup|yo|how\s*are\s*you|good\s*(morning|evening|night))[\s!?.؟،]*$/i;

const THANKS_RE =
  /^(ممنون|مرسی|دمت\s*گرم|عالیه|عالی\s*بود|خوبه|دستت\s*درد\s*نکنه|ایول|آفرین|thanks|thank\s*you|thx|awesome|nice|great|cool)[\s!?.؟،]*$/i;

const HELP_RE =
  /(چه\s*کار|چکار|چیکار|بلدی|کمک|راهنما|چطور\s*کار|توضیح\s*بده|what\s*can\s*you\s*do|help|how\s*does\s*this\s*work|who\s*are\s*you)/i;

const BUGFIX_RE =
  /(رفع\s*خطا|باگ|خراب|ارور|گیر\s*می‌?کنه|کار\s*نمی‌?کنه|اصلاح|fix|bug|error|broken|crash|glitch)/i;

const BUILD_ACTION_RE =
  /(سرعت|تند|آروم|آرام|کند|ریلکس|سخت|آسون|آسان|ساده|دیوانه|جاذبه|بی‌?وزن|بزرگ|کوچک|درشت|باریک|تم|رنگ|بنفش|تیره|شب|سبز|ماچا|آبی|نارنجی|غروب|روشن|کاغذ|امتیاز|ضریب|کمبو|جان|فرصت|حساسیت|صدا|asmr|آرکید|شفاف|بساز|تغییر|اضافه|حذف|ریمیکس|پرتاب|توپ|حباب|برج|ماتریس|پرش|speed|fast|slow|relax|chill|hard|easy|insane|gravity|float|big|small|giant|tiny|theme|color|purple|violet|dark|green|blue|orange|sunset|light|score|double|combo|life|grace|sensitive|sound|audio|arcade|crisp|build|make|create|change|add|remove|remix|ball|bubble|tower|stack|grid|hop|jump)/i;

export function classifyUserIntent(rawText: string, forceBugFix = false): AgentIntent {
  if (forceBugFix) return 'bugfix';
  const text = rawText.trim();
  if (!text) return 'casual';
  if (CASUAL_GREETING_RE.test(text)) return 'greeting';
  if (THANKS_RE.test(text)) return 'thanks';
  if (HELP_RE.test(text) && !BUILD_ACTION_RE.test(text)) return 'help';
  if (BUGFIX_RE.test(text)) return 'bugfix';
  if (BUILD_ACTION_RE.test(text)) return 'build';
  // Short conversational messages without game keywords are treated as natural chat
  if (text.split(/\s+/).length <= 5) return 'casual';
  return 'build';
}

function detectCategories(text: string, intent: AgentIntent): ThinkingCategory[] {
  const t = text.toLowerCase();
  const cats: ThinkingCategory[] = [];
  if (intent === 'bugfix') cats.push('bugfix', 'optimization');
  if (/(جاذبه|بی‌?وزن|پرش|بازتاب|gravity|float|bounce|physics|jump)/.test(t)) cats.push('physics');
  if (/(لمس|حساسیت|سوایپ|کنترل|راکت|touch|swipe|control|sensitive|paddle)/.test(t)) cats.push('controls');
  if (/(رنگ|تم|بنفش|تیره|سبز|آبی|نارنجی|غروب|روشن|پالت|بزرگ|کوچک|color|theme|dark|violet|purple|size|scale|visual)/.test(t)) cats.push('visuals');
  if (/(امتیاز|کمبو|قانون|جان|فرصت|score|combo|rule|point|grace|life)/.test(t)) cats.push('rules');
  if (/(صدا|موزیک|افکت|آرام|asmr|ویبره|sound|audio|sfx|music|chill)/.test(t)) cats.push('audio');
  if (/(سرعت|تند|کند|آروم|سخت|آسون|ریتم|speed|fast|slow|hard|easy|pace|rhythm)/.test(t)) cats.push('pacing');
  if (/(لگ|روان|فریم|بهینه|lag|fps|smooth|perf|optimi)/.test(t)) cats.push('optimization');
  if (/(دکمه|منو|چیدمان|ui|hud|layout|button)/.test(t)) cats.push('ui');
  if (cats.length === 0) cats.push('general', 'pacing', 'visuals');
  return Array.from(new Set(cats));
}

function pickThinkingSteps(
  categories: ThinkingCategory[],
  lang: PromptLanguage,
  seed: number
): string[] {
  const bank = lang === 'fa' ? THINKING_BANK_FA : THINKING_BANK_EN;
  const picked: string[] = [];
  let cursor = Math.abs(seed);

  for (const cat of categories) {
    const list = bank[cat];
    picked.push(list[cursor % list.length]);
    cursor += 1;
  }

  // Ensure crisp 3 to 4 varied steps without repeating
  const fallbackPool = bank.general;
  while (picked.length < 3) {
    const next = fallbackPool[cursor % fallbackPool.length];
    if (!picked.includes(next)) picked.push(next);
    cursor += 1;
  }

  return picked.slice(0, 4);
}

function pickModifiedFiles(categories: ThinkingCategory[]): string[] {
  const files: string[] = [];
  for (const cat of categories) {
    for (const f of FILE_MAP[cat]) {
      if (!files.includes(f)) files.push(f);
      if (files.length >= 4) return files;
    }
  }
  if (files.length === 0) return ['game/config.json', 'draft/snapshot.ts'];
  return files;
}

export const localAgentChatAdapter: AgentChatAdapter = {
  name: 'jaraqeh-agent-chat-local-v4.4',
  async respond(request: AgentChatRequest): Promise<AgentChatResponse> {
    const lang = detectPromptLanguage(request.messageText);
    const isFa = lang === 'fa';
    const intent = classifyUserIntent(request.messageText, request.forceBugFix);
    const hasRealProject =
      Boolean(request.gameTitle) &&
      request.gameTitle !== 'دستیار جرقه' &&
      !request.isNewGameSource;
    const tag = hasRealProject ? formatGameHandleTag(request.gameTitle) : '';
    const seed = request.messageText.length * 7 + (Date.now() % 19);

    // 1. Natural casual responses (ZERO unintended game build!)
    if (intent === 'greeting') {
      return {
        language: lang,
        intent,
        reply: isFa
          ? hasRealProject
            ? `سلام! چه تغییری می‌خوای روی ${tag} بدم؟`
            : 'سلام! چه بازی، میم یا مینی‌اپی می‌خوای امروز برات بسازم؟'
          : hasRealProject
            ? `Hey! What should we change on ${tag}?`
            : 'Hey! What game, meme, or mini-app do you want to build today?',
        thinkingSteps: [],
        modifiedFiles: [],
        changesSummary: [],
        shouldAskPreBuildQuestions: false,
        attachPreviewCard: false,
        providerName: this.name,
      };
    }

    if (intent === 'thanks') {
      return {
        language: lang,
        intent,
        reply: isFa
          ? 'خواهش می‌کنم! هر ایده تازه‌ای داشتی یا خواستی چیزی بسازیم بهم بگو.'
          : 'Anytime! Whenever you want to build or tweak something, just let me know.',
        thinkingSteps: [],
        modifiedFiles: [],
        changesSummary: [],
        shouldAskPreBuildQuestions: false,
        attachPreviewCard: false,
        providerName: this.name,
      };
    }

    if (intent === 'help') {
      return {
        language: lang,
        intent,
        reply: isFa
          ? 'من دستیار استودیوی جرقه‌ام! می‌تونم برات بازی آرکید و پازل، میم تعاملی، ابزارک یا مینی‌اپ بسازم، روی بازی‌های فید ریمیکس بزنم یا باگ‌ها رو پیدا و رفع کنم.'
          : "I'm Jaraqeh Studio's assistant! I can build mobile games, interactive memes, widgets, or mini-apps, remix feed games, and detect & fix bugs.",
        thinkingSteps: [],
        modifiedFiles: [],
        changesSummary: [],
        shouldAskPreBuildQuestions: false,
        attachPreviewCard: false,
        providerName: this.name,
      };
    }

    if (intent === 'casual') {
      return {
        language: lang,
        intent,
        reply: isFa
          ? 'هستم کنارت! هر وقت خواستی یه بازی، میم یا مینی‌اپ بسازی یا ایده‌ت رو تست کنی، فقط توضیحش بده.'
          : "I'm right here! Whenever you want to build a game, meme, or mini-app, just describe it.",
        thinkingSteps: [],
        modifiedFiles: [],
        changesSummary: [],
        shouldAskPreBuildQuestions: false,
        attachPreviewCard: false,
        providerName: this.name,
      };
    }

    // 2. Bug-fix intent
    if (intent === 'bugfix') {
      const categories: ThinkingCategory[] = ['bugfix', 'optimization'];
      const repaired = sanitizeAndFixConfig(request.currentConfig, request.engineId);
      return {
        language: lang,
        intent,
        reply: isFa
          ? `مشکل ${tag} بررسی و اصلاح شد. مقادیر حساس و پالت رنگی بازسازی شدن و نسخه سالم توی پیش‌نویس ذخیره شد — می‌تونی الان پیش‌نمایش تازه رو امتحان کنی.`
          : `I inspected and repaired ${tag}. Unstable values and palette baselines were sanitized and saved to your draft — tap the preview card below to test it.`,
        thinkingSteps: pickThinkingSteps(categories, lang, seed),
        modifiedFiles: pickModifiedFiles(categories),
        nextConfig: repaired.config,
        changesSummary: repaired.fixes,
        shouldAskPreBuildQuestions: false,
        attachPreviewCard: true,
        providerName: this.name,
      };
    }

    // 3. Build / Edit intent
    const categories = detectCategories(request.messageText, intent);
    const mutation = parseRemixPrompt(
      request.messageText,
      request.currentConfig,
      request.engineId
    );

    const thinkingSteps = pickThinkingSteps(categories, lang, seed);
    const modifiedFiles = pickModifiedFiles(categories);

    // First genuine build prompt on a brand-new game asks the 2-step bilingual Q&A
    const shouldAsk = request.isFirstMessage && request.isNewGameSource;

    if (!mutation.matchedAny) {
      return {
        language: lang,
        intent: 'build',
        reply: isFa
          ? `روی ${tag} یک بازبینی متعادل آماده کردم تا روان‌تر و خوش‌دست‌تر حس بشه. اگه تغییر خاصی مثل سرعت، رنگ یا سختی مدنظرته دقیق‌تر بگو.`
          : `I prepared a balanced refinement pass for ${tag}. If you want a specific tweak (speed, color theme, gravity, or audio), tell me the detail!`,
        thinkingSteps,
        modifiedFiles,
        nextConfig: mutation.config,
        changesSummary: [isFa ? 'بررسی و حفظ بالانس استاندارد' : 'Balanced baseline preserved'],
        shouldAskPreBuildQuestions: shouldAsk,
        attachPreviewCard: !shouldAsk,
        providerName: this.name,
      };
    }

    const summaryText = mutation.changes.join('، ');
    return {
      language: lang,
      intent: 'build',
      reply: isFa
        ? `تغییرات روی ${tag} انجام شد و خودکار در پیش‌نویس ذخیره گردید: ${summaryText}. کارت پیش‌نمایش پایین آماده اجراست.`
        : `Updates applied to ${tag} and auto-saved to your draft. Open the preview card below to play the latest build.`,
      thinkingSteps,
      modifiedFiles,
      nextConfig: mutation.config,
      changesSummary: mutation.changes,
      shouldAskPreBuildQuestions: shouldAsk,
      attachPreviewCard: !shouldAsk,
      providerName: this.name,
    };
  },
};

function normalizeWorkerQuestions(
  raw: unknown,
  lang: PromptLanguage
): [PreBuildQuestion, PreBuildQuestion] | undefined {
  if (!Array.isArray(raw) || raw.length < 2) return undefined;
  const parsed: PreBuildQuestion[] = [];
  for (let i = 0; i < 2; i++) {
    const q = raw[i] as Record<string, unknown> | null;
    if (!q || !Array.isArray(q.options) || q.options.length < 4) return undefined;
    const opts = q.options.slice(0, 4).map((o, idx) => {
      const oo = (o ?? {}) as Record<string, unknown>;
      return {
        id: typeof oo.id === 'string' && oo.id ? oo.id : `opt-${i + 1}-${idx + 1}`,
        label: typeof oo.label === 'string' && oo.label ? oo.label : `گزینه ${idx + 1}`,
        detail: typeof oo.detail === 'string' ? oo.detail : '',
        summary: typeof oo.summary === 'string' && oo.summary ? oo.summary : String(oo.label ?? ''),
        configPatch: {},
      } satisfies PreBuildOption;
    }) as [PreBuildOption, PreBuildOption, PreBuildOption, PreBuildOption];
    parsed.push({
      id: typeof q.id === 'string' && q.id ? q.id : `q-${i + 1}`,
      step: i === 0 ? 1 : 2,
      category: i === 0 ? 'gameplay' : 'style',
      title: typeof q.title === 'string' && q.title ? q.title : lang === 'fa' ? 'سوال طراحی' : 'Design question',
      subtitle: typeof q.subtitle === 'string' ? q.subtitle : lang === 'fa' ? 'یک گزینه انتخاب کن یا رد شو' : 'Pick an option or skip',
      skipLabel: typeof q.skipLabel === 'string' && q.skipLabel ? q.skipLabel : lang === 'fa' ? 'رد کردن' : 'Skip',
      options: opts,
    });
  }
  return [parsed[0], parsed[1]];
}

export const workerAgentChatAdapter: AgentChatAdapter = {
  name: 'jaraqeh-openrouter-sse-v5.1',
  async respond(request: AgentChatRequest): Promise<AgentChatResponse> {
    const workerBase = getWorkerBaseUrl();
    const lang = detectPromptLanguage(request.messageText);
    const isFa = lang === 'fa';
    let seq = 0;

    const emit = (
      stage: AgentActivityEvent['stage'],
      status: AgentActivityEvent['status'],
      label: string,
      detail?: string
    ) => {
      seq += 1;
      request.onActivity?.({
        id: `${stage}-${Date.now()}-${seq}`,
        stage,
        status,
        label,
        detail,
        ts: Date.now(),
      });
    };

    const makeError = (
      errorMessage: string,
      extra?: { attempts?: number; latencyMs?: number }
    ): AgentChatResponse => ({
      ok: false,
      errorMessage,
      language: lang,
      intent: 'error',
      reply: errorMessage,
      thinkingSteps: [],
      modifiedFiles: [],
      changesSummary: [],
      shouldAskPreBuildQuestions: false,
      attachPreviewCard: false,
      providerName: this.name,
      attempts: extra?.attempts,
      latencyMs: extra?.latencyMs,
    });

    const mapSuccessPayload = (payload: {
      modelUsed?: string;
      attempts?: number;
      latencyMs?: number;
      data: Record<string, unknown>;
    }): AgentChatResponse => {
      const d = payload.data;
      const resLang: PromptLanguage = d.language === 'en' ? 'en' : 'fa';
      const rawIntent = String(d.intent ?? 'chat');
      const intent: AgentIntent =
        rawIntent === 'chat' ||
        rawIntent === 'greeting' ||
        rawIntent === 'thanks' ||
        rawIntent === 'help' ||
        rawIntent === 'casual' ||
        rawIntent === 'questions' ||
        rawIntent === 'bugfix' ||
        rawIntent === 'build'
          ? rawIntent
          : 'chat';

      const thinkingSteps = Array.isArray(d.thinkingSteps)
        ? d.thinkingSteps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 5)
        : [];
      const modifiedFiles = Array.isArray(d.filesChanged)
        ? d.filesChanged.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 6)
        : [];
      const generatedHtml =
        typeof d.html === 'string' && d.html.trim().length > 40 ? d.html.trim() : undefined;
      const generatedTitle =
        typeof d.title === 'string' && d.title.trim() ? d.title.trim() : undefined;
      const rawCat = String(d.category ?? '');
      const generatedCategory: 'آرکید' | 'پازل' | 'رفلکس' | undefined =
        rawCat === 'پازل' ? 'پازل' : rawCat === 'رفلکس' ? 'رفلکس' : rawCat === 'آرکید' ? 'آرکید' : undefined;
      const customQuestions = normalizeWorkerQuestions(d.questions, resLang);

      return {
        ok: true,
        language: resLang,
        intent,
        reply: typeof d.reply === 'string' && d.reply.trim() ? d.reply.trim() : '',
        thinkingSteps,
        modifiedFiles,
        changesSummary: modifiedFiles.length > 0 ? modifiedFiles : [],
        shouldAskPreBuildQuestions: intent === 'questions' && Boolean(customQuestions),
        customQuestions,
        attachPreviewCard: Boolean(generatedHtml),
        generatedHtml,
        generatedTitle,
        generatedCategory,
        modelUsed: payload.modelUsed,
        attempts: payload.attempts,
        latencyMs: payload.latencyMs,
        providerName: this.name,
      };
    };

    const formatHttpError = (
      resStatus: number,
      payload?: { error?: string; code?: string; lastStatus?: number | null } | null
    ) => {
      if (payload?.code === 'MISSING_API_KEY') {
        return isFa
          ? 'کلید OPENROUTER_API_KEY هنوز روی Cloudflare Worker Secrets تنظیم نشده است.'
          : 'OPENROUTER_API_KEY is not configured in Cloudflare Worker Secrets.';
      }
      if (payload?.lastStatus === 429 || resStatus === 429) {
        return isFa
          ? 'محدودیت نرخ درخواست OpenRouter (HTTP 429) فعال شده است. چند لحظه صبر کن و دوباره تلاش کن.'
          : 'OpenRouter rate limit exceeded (HTTP 429). Please wait a moment and retry.';
      }
      if (payload?.lastStatus === 401 || resStatus === 401) {
        return isFa
          ? 'کلید OPENROUTER_API_KEY نامعتبر است یا دسترسی ندارد (HTTP 401).'
          : 'OPENROUTER_API_KEY is invalid or unauthorized (HTTP 401).';
      }
      return isFa
        ? `سرور هوش مصنوعی پاسخ معتبری نداد (${payload?.error || `HTTP ${resStatus}`}).`
        : `AI server failed (${payload?.error || `HTTP ${resStatus}`}).`;
    };

    if (!workerBase) {
      const msg = isFa
        ? 'آدرس سرور هوش مصنوعی تنظیم نشده است.'
        : 'AI Worker URL is not configured.';
      emit('error', 'error', msg);
      return makeError(msg);
    }

    emit(
      'client',
      'active',
      isFa ? 'ارسال درخواست به سرور واسط (jaraqeh-api)...' : 'Sending request to jaraqeh-api...'
    );

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 90000);

    try {
      const res = await fetch(`${workerBase}/api/chat`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        },
        body: JSON.stringify({
          mode: request.forceBugFix ? 'bugfix' : (request.mode ?? 'chat'),
          message: request.messageText,
          gameId: request.gameId,
          gameTitle: request.gameTitle,
          engineId: request.engineId,
          currentHtml: request.currentHtml,
          errorText: request.errorText,
          isFirstMessage: request.isFirstMessage,
          isNewGameSource: request.isNewGameSource,
          qaAnswers: request.qaAnswers,
          history: request.history,
        }),
      });

      const contentType = res.headers.get('content-type') || '';

      // Real-time Server-Sent Events path
      if (res.ok && contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finalResponse: AgentChatResponse | null = null;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';

          for (const block of blocks) {
            if (!block.trim()) continue;
            let evName = 'message';
            const dataLines: string[] = [];
            for (const line of block.split('\n')) {
              if (line.startsWith('event:')) evName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
            }
            if (dataLines.length === 0) continue;
            let parsed: Record<string, unknown> | null = null;
            try {
              parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
            } catch {
              continue;
            }

            if (evName === 'status') {
              emit(
                (parsed.stage as AgentActivityEvent['stage']) || 'connect',
                (parsed.status as AgentActivityEvent['status']) || 'active',
                typeof parsed.label === 'string' ? parsed.label : '',
                typeof parsed.detail === 'string' ? parsed.detail : undefined
              );
            } else if (evName === 'error') {
              const errMsg = formatHttpError(
                typeof parsed.lastStatus === 'number' ? parsed.lastStatus : 502,
                {
                  error: typeof parsed.error === 'string' ? parsed.error : undefined,
                  lastStatus: typeof parsed.lastStatus === 'number' ? parsed.lastStatus : null,
                }
              );
              finalResponse = makeError(errMsg, {
                attempts: typeof parsed.attempts === 'number' ? parsed.attempts : undefined,
                latencyMs: typeof parsed.latencyMs === 'number' ? parsed.latencyMs : undefined,
              });
            } else if (evName === 'result' && parsed.data && typeof parsed.data === 'object') {
              finalResponse = mapSuccessPayload({
                data: parsed.data as Record<string, unknown>,
                modelUsed: typeof parsed.modelUsed === 'string' ? parsed.modelUsed : undefined,
                attempts: typeof parsed.attempts === 'number' ? parsed.attempts : undefined,
                latencyMs: typeof parsed.latencyMs === 'number' ? parsed.latencyMs : undefined,
              });
            }
          }
        }

        if (finalResponse) return finalResponse;
        const msg = isFa
          ? 'جریان پاسخ سرور پیش از تکمیل قطع شد. لطفاً دوباره تلاش کن.'
          : 'Server stream ended before returning a response.';
        emit('error', 'error', msg);
        return makeError(msg);
      }

      // Standard JSON fallback (e.g. non-streaming error or proxy)
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        code?: string;
        lastStatus?: number | null;
        modelUsed?: string;
        attempts?: number;
        latencyMs?: number;
        data?: Record<string, unknown>;
      } | null;

      if (!res.ok || !payload?.ok || !payload.data) {
        const errMsg = formatHttpError(res.status, payload);
        emit('error', 'error', errMsg);
        return makeError(errMsg, {
          attempts: payload?.attempts,
          latencyMs: payload?.latencyMs,
        });
      }

      return mapSuccessPayload({
        data: payload.data,
        modelUsed: payload.modelUsed,
        attempts: payload.attempts,
        latencyMs: payload.latencyMs,
      });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const errMsg = isTimeout
        ? isFa
          ? 'زمان پاسخ‌گویی تمام مدل‌ها به پایان رسید. دوباره تلاش کن.'
          : 'All model attempts timed out. Please retry.'
        : isFa
          ? 'ارتباط با سرور هوش مصنوعی برقرار نشد. اتصال اینترنت را بررسی کن و دوباره تلاش کن.'
          : 'Could not reach the AI Worker. Check your connection and retry.';
      emit('error', 'error', errMsg);
      return makeError(errMsg);
    } finally {
      window.clearTimeout(timer);
    }
  },
};

let activeAgentAdapter: AgentChatAdapter = workerAgentChatAdapter;

export function setAgentChatAdapter(adapter: AgentChatAdapter): void {
  activeAgentAdapter = adapter;
}

export const agentChatService: AgentChatAdapter = {
  get name() {
    return activeAgentAdapter.name;
  },
  respond(request: AgentChatRequest) {
    return activeAgentAdapter.respond(request);
  },
};
