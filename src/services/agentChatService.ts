import type { EngineId, GameConfig } from '../types/app';
import { detectPromptLanguage, type PromptLanguage } from './preBuildQuestionService';
import { parseRemixPrompt } from './promptMutator';
import { sanitizeAndFixConfig } from './errorDetector';
import { formatGameHandleTag } from './remixPromptAdapter';

export type AgentIntent =
  | 'greeting'
  | 'thanks'
  | 'help'
  | 'casual'
  | 'bugfix'
  | 'build';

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
}

export interface AgentChatResponse {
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
    const tag = formatGameHandleTag(request.gameTitle);
    const seed = request.messageText.length * 7 + Date.now() % 19;

    // 1. Natural casual responses (ZERO unintended game build!)
    if (intent === 'greeting') {
      return {
        language: lang,
        intent,
        reply: isFa
          ? `سلام! خوبم، ممنون که سر زدی. الان روی ${tag} هستم — هر تغییری توی سرعت، فیزیک، تم رنگی، سختی یا حس صدا خواستی بهم بگو تا مستقیم برات انجامش بدم.`
          : `Hey! Doing great — I'm ready on ${tag}. Tell me anything you'd like to adjust in speed, physics, palette, rules, or audio.`,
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
          ? `خواهش می‌کنم! هر زمان خواستی ${tag} رو ریزتر تنظیم کنیم یا یه حس تازه‌تر بهش بدیم، فقط برام بنویس.`
          : `Anytime! Whenever you want to tweak ${tag} further or try a new vibe, just let me know.`,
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
          ? `روی ${tag} می‌تونم این کارها رو برات انجام بدم:\n• تنظیم سرعت، سختی، جاذبه و اندازه اجزا\n• عوض کردن تم رنگی و فضای بصری (مثلاً بنفش تیره، ماچا یا غروب)\n• تغییر لحن صدا (شفاف، آرام ASMR یا آرکید)\n• فعال‌سازی کمبو سریع، امتیاز دوبرابر یا فرصت بیشتر\n• تشخیص و رفع خودکار باگ‌های بازی`
          : `On ${tag}, I can help you with:\n• Tuning speed, difficulty, gravity, and object scale\n• Switching palettes & visual mood\n• Adjusting audio style (crisp, chill ASMR, arcade)\n• Enabling fast combos, double points, or extra grace\n• Detecting and fixing runtime bugs automatically`,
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
          ? `متوجه شدم! اگه می‌خوای تغییری روی ${tag} اعمال کنم، مثلاً بگو «سرعتش بیشتر شه»، «تمش بنفش تیره شه» یا «آروم و ریلکس شه».`
          : `Got it! If you'd like me to edit ${tag}, try saying things like "make it faster", "switch to deep violet theme", or "add low gravity".`,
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

let activeAgentAdapter: AgentChatAdapter = localAgentChatAdapter;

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
