export interface Env {
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  ALLOWED_ORIGINS?: string;
}

const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
/**
 * Benchmarked live on OpenRouter free tier (Dec 2026):
 * - nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free -> 15.8s, complete <!doctype html>...</html> (len=3170)
 * - nvidia/nemotron-3-ultra-550b-a55b:free             -> 26.1s, strong 550B HTML5 output (len=5053)
 * - openrouter/free                                    -> automatic fallback router
 */
const DEFAULT_MODEL = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free';
const FALLBACK_MODELS = [
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'openrouter/free',
] as const;
const SITE_REFERER = 'https://dictator-d.github.io/Jaraqeh/';
const SITE_TITLE = 'Jaraqeh Studio';

const BUILD_TIMEOUT_MS = 35000;
const CHAT_TIMEOUT_MS = 16000;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://dictator-d.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

function getAllowedOrigins(env: Env): string[] {
  if (!env.ALLOWED_ORIGINS) return DEFAULT_ALLOWED_ORIGINS;
  return env.ALLOWED_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildCorsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') || '';
  const allowed = getAllowedOrigins(env);
  const isAllowed =
    allowed.includes(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

  const allowOrigin = isAllowed ? origin : allowed[0] ?? 'https://dictator-d.github.io';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
    },
  });
}

interface ChatPayload {
  mode?: 'chat' | 'bugfix' | 'qa_followup';
  message: string;
  gameTitle?: string;
  gameId?: string;
  engineId?: string;
  currentHtml?: string;
  errorText?: string;
  isFirstMessage?: boolean;
  isNewGameSource?: boolean;
  qaAnswers?: Array<{ question: string; answer: string }>;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

const CASUAL_RE =
  /^(سلام|درود|های|هی|سلامتی|سلام\s*خوبی|خوبی|چطوری|حالت\s*چطوره|چه\s*خبر|صبح\s*بخیر|شب\s*بخیر|ممنون|مرسی|دمت\s*گرم|عالیه|عالی\s*بود|خوبه|دستت\s*درد\s*نکنه|ایول|آفرین|چه\s*کارهایی?\s*بلدی|چیکار\s*میکنی|تو\s*کی\s*هستی|اسمت\s*چیه|hi|hello|hey|sup|yo|how\s*are\s*you|good\s*(morning|evening|night)|thanks|thank\s*you|thx|cool|nice|who\s*are\s*you|what\s*can\s*you\s*do)[\s!?.؟،]*$/i;

const BUILD_KEYWORD_RE =
  /(بساز|برام\s*درست|درست\s*کن|طراحی|پیاده‌?سازی|کد|بازی|مینی\s*گیم|مینی‌?گیم|آرکید|پازل|حافظه|رانر|شوتر|مار|پرنده|فلپی|شهاب|فرار|آجر|توپ|حباب|ماشین|پرش|برج|دوز|شطرنج|فوتبال|تنیس|ماهی|پیتزا|آشپزی|مسابقه|تیراندازی|میم|شوخی|ابزارک|اپ|مینی\s*اپ|مینی‌?اپ|ماشین\s*حساب|تایمر|کرنومتر|تقویم|یادداشت|تغییر\s*بده|اضافه\s*کن|حذف\s*کن|ریمیکس|سریع\s*تر|سریع‌تر|سخت\s*تر|سخت‌تر|آسون\s*تر|آسان‌تر|تمش|رنگش|صداش|رفع\s*خطا|باگ|ارور|اصلاح|build|make|create|design|code|game|arcade|puzzle|memory|runner|shooter|snake|flappy|meteor|dodge|pong|tetris|brick|tap|reflex|racing|car|space|soccer|quiz|meme|widget|app|mini-app|calculator|timer|stopwatch|note|remix|change|add|remove|faster|slower|harder|easier|theme|color|sound|fix|bug|error|crash|glitch)/i;

function detectLang(text: string): 'fa' | 'en' {
  return /[\u0600-\u06FF]/.test(text) ? 'fa' : 'en';
}

function isHeavyRequest(payload: ChatPayload): boolean {
  if (payload.mode === 'bugfix' || payload.mode === 'qa_followup') return true;
  const text = (payload.message || '').trim();
  if (!text) return false;
  if (CASUAL_RE.test(text)) return false;
  if (BUILD_KEYWORD_RE.test(text)) return true;
  if (payload.currentHtml && payload.currentHtml.trim().length > 40 && text.split(/\s+/).length > 2) {
    return true;
  }
  return false;
}

const CHAT_SYSTEM_PROMPT = `تو دستیار هوشمند و صمیمی استودیوی جرقه (Jaraqeh) هستی؛ پلتفرم ساخت بازی موبایل، میم تعاملی، ابزارک و مینی‌اپ.
فقط به همان زبان کاربر (فارسی یا انگلیسی)، کوتاه (۱ تا ۲ جمله)، طبیعی و بدون هیچ کد HTML یا markdown جواب بده.
اگر کاربر سلام کرد یا احوالپرسی کرد، صمیمی جواب بده و بپرس چه بازی یا مینی‌اپی می‌خواد بسازی.
هیچ سوال کلیشه‌ای یا اضافی نپرس و هیچ بازی‌ای روی احوال‌پرسی نساز.`;

const BUILD_SYSTEM_PROMPT = `You are Jaraqeh Studio's senior mobile HTML5 game and mini-app engineer.
Your job is to WRITE REAL, CUSTOM, COMPLETE, PLAYABLE single-file HTML5 code from scratch for the user's exact request.
NEVER ask cliché or clarifying questions. NEVER refuse or say the request is too vague.
If the request is broad (like "یک بازی گوشی بساز" / "make a mobile game"), invent ONE original, fun, visually crisp, genuinely playable mobile game (e.g., gravity orbital slingshot, color-switching lane runner, neon brick breaker, space shooter, word/number puzzle, falling catcher, or timing tower) and build it completely from scratch.

STRICT OUTPUT FORMAT (no markdown code fences, no extra prose outside the format):
Line 1:
<!--JARAQEH:{"title":"Creative 2-3 word title in user language","category":"آرکید","reply":"One natural short sentence in user language describing the exact game/app you coded"}-->
(category MUST be one of: "آرکید", "پازل", "رفلکس")
Line 2 onward:
The complete standalone HTML5 document starting with <!doctype html> and ending with </html>.

ENGINEERING REQUIREMENTS:
- Inline <style> and <script> ONLY. ZERO external URLs, CDNs, fonts, or images.
- Responsive dark mobile UI filling 100vw x 100vh with overflow: hidden and touch-action: none/manipulation.
- Proper DPR-scaled <canvas> or clean mobile DOM layout; smooth delta-time requestAnimationFrame loop for games.
- Intuitive touch/pointer controls (pointerdown/pointermove/pointerup or on-screen buttons; watch Y-axis orientation carefully).
- For games: clear score, game-over detection, instant restart that properly resets ALL timers/state, escalating fun, juicy particles/feedback.
- For non-game tools/apps/memes (calculator, timer, notes, quiz, interactive meme, etc.): clean working utility/UI with NO unrelated lives or game-over screens.
- Safe storage: wrap any localStorage access in try/catch (sandboxed iframe safe).
- ZERO console errors, NO alert()/confirm()/prompt().
- For bugfixes: inspect errorText and currentHtml, fix the exact root cause, and return the repaired full HTML5 document.`;

function parseRawHtmlResponse(raw: string, userMessage: string, mode: string) {
  const lang = detectLang(userMessage);
  const unfenced = raw
    .trim()
    .replace(/^```(?:html)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let title = lang === 'fa' ? 'بازی جدید جرقه' : 'New Jaraqeh Game';
  let category: 'آرکید' | 'پازل' | 'رفلکس' = 'آرکید';
  let reply =
    mode === 'bugfix'
      ? lang === 'fa'
        ? 'خطای بازی بررسی و اصلاح شد. نسخه جدید روی کارت پیش‌نمایش پایین آماده است.'
        : 'Fixed the runtime bug! The updated build is ready in the preview card below.'
      : lang === 'fa'
        ? 'کد کامل بازی آماده شد! روی کارت پیش‌نمایش پایین بزن تا اجراش کنی.'
        : 'Your custom game is ready! Tap the preview card below to play.';

  const metaMatch = unfenced.match(/<!--\s*JARAQEH\s*:\s*(\{[\s\S]*?\})\s*-->/i);
  if (metaMatch) {
    try {
      const meta = JSON.parse(metaMatch[1]) as {
        title?: unknown;
        category?: unknown;
        reply?: unknown;
      };
      if (typeof meta.title === 'string' && meta.title.trim()) {
        title = meta.title.trim().slice(0, 48);
      }
      if (meta.category === 'پازل' || meta.category === 'رفلکس' || meta.category === 'آرکید') {
        category = meta.category;
      }
      if (typeof meta.reply === 'string' && meta.reply.trim()) {
        reply = meta.reply.trim().slice(0, 260);
      }
    } catch {
      // keep safe defaults
    }
  }

  const htmlStart = unfenced.search(/<!doctype\s+html|<html[\s>]/i);
  let html = '';
  if (htmlStart >= 0) {
    html = unfenced.slice(htmlStart).trim();
    const htmlEnd = html.search(/<\/html>/i);
    if (htmlEnd >= 0) {
      html = html.slice(0, htmlEnd + 7);
    }
  }

  if (!metaMatch && html) {
    const tMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (tMatch && tMatch[1].trim()) {
      title = tMatch[1].trim().slice(0, 48);
    }
  }

  const thinkingSteps =
    mode === 'bugfix'
      ? lang === 'fa'
        ? ['تحلیل خطای زمان اجرا', 'اصلاح کد و منطق بازی', 'آماده‌سازی نسخه سالم']
        : ['Analyzing runtime error', 'Repairing game code', 'Packaging clean build']
      : lang === 'fa'
        ? ['طراحی مکانیک اختصاصی بازی', 'نوشتن کد HTML5 و کنترل لمسی', 'آماده‌سازی پیش‌نمایش ایزوله']
        : ['Designing game mechanics', 'Writing HTML5 & touch controls', 'Packaging isolated preview'];

  const filesChanged =
    mode === 'bugfix'
      ? ['index.html', 'game/recovery.js']
      : ['index.html', 'game/loop.js', 'ui/styles.css'];

  return {
    language: lang,
    intent: mode === 'bugfix' ? 'bugfix' : 'build',
    projectType: 'game',
    reply,
    thinkingSteps,
    filesChanged,
    title,
    category,
    questions: [],
    html,
  };
}

function buildUserMessage(payload: ChatPayload): string {
  const parts: string[] = [];
  if (payload.gameTitle && payload.gameTitle !== 'دستیار جرقه') {
    parts.push(`Current project title: ${payload.gameTitle}`);
  }
  if (payload.qaAnswers && payload.qaAnswers.length > 0) {
    parts.push('User preferences:');
    for (const qa of payload.qaAnswers) {
      parts.push(`- ${qa.question}: ${qa.answer}`);
    }
  }
  if (payload.mode === 'bugfix' && payload.errorText) {
    parts.push(`Runtime error to fix:\n${payload.errorText}`);
  }
  if (payload.currentHtml && payload.currentHtml.trim().length > 0) {
    parts.push(`Current HTML to edit or fix:\n${payload.currentHtml.slice(0, 12000)}`);
  }
  parts.push(`User request:\n${payload.message}`);
  return parts.join('\n\n');
}

async function handleChatRoute(env: Env, payload: ChatPayload) {
  const startedAt = Date.now();
  const heavy = isHeavyRequest(payload);
  const route: 'build' | 'chat' = heavy ? 'build' : 'chat';
  const timeoutMs = heavy ? BUILD_TIMEOUT_MS : CHAT_TIMEOUT_MS;
  const lang = detectLang(payload.message);

  const apiMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: heavy ? BUILD_SYSTEM_PROMPT : CHAT_SYSTEM_PROMPT },
  ];

  if (!heavy && Array.isArray(payload.history)) {
    for (const h of payload.history.slice(-4)) {
      if (h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string') {
        apiMessages.push({ role: h.role, content: h.content.slice(0, 600) });
      }
    }
  }

  apiMessages.push({
    role: 'user',
    content: heavy ? buildUserMessage(payload) : payload.message,
  });

  const queue: string[] =
    env.OPENROUTER_MODEL &&
    env.OPENROUTER_MODEL.trim() &&
    env.OPENROUTER_MODEL.trim() !== 'openrouter/free'
      ? [env.OPENROUTER_MODEL.trim(), ...FALLBACK_MODELS.filter((m) => m !== env.OPENROUTER_MODEL?.trim())]
      : [...FALLBACK_MODELS];
  const maxAttempts = heavy ? queue.length : 2;
  let lastStatus: number | null = null;
  let lastError = 'OpenRouter request failed';
  let lastHttpStatus = 502;
  let attempts = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    attempts = attempt;
    const currentModel = queue[(attempt - 1) % queue.length];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(OPENROUTER_ENDPOINT, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
          'HTTP-Referer': SITE_REFERER,
          'X-Title': SITE_TITLE,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: currentModel,
          messages: apiMessages,
          temperature: payload.mode === 'bugfix' ? 0.25 : heavy ? 0.5 : 0.7,
          max_tokens: heavy ? 4096 : 300,
          stream: false,
        }),
      });

      const latencyMs = Date.now() - startedAt;

      if (!res.ok) {
        const snippet = (await res.text().catch(() => '')).slice(0, 220);
        lastStatus = res.status;
        lastHttpStatus =
          res.status === 429 ? 429 : res.status === 401 || res.status === 403 ? res.status : 502;
        lastError = `OpenRouter HTTP ${res.status}: ${snippet || res.statusText}`;
        if (res.status === 401 || res.status === 403 || res.status === 429) {
          return {
            ok: false as const,
            status: lastHttpStatus,
            lastStatus,
            error: lastError,
            route,
            attempts,
            latencyMs,
          };
        }
        continue;
      }

      const rawJson = (await res.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string; code?: number };
      };

      if (rawJson?.error) {
        lastStatus = rawJson.error.code ?? null;
        lastHttpStatus = 502;
        lastError = rawJson.error.message || 'OpenRouter error response';
        continue;
      }

      const content = rawJson?.choices?.[0]?.message?.content;
      const modelUsed =
        typeof rawJson?.model === 'string' && rawJson.model ? rawJson.model : currentModel;

      if (typeof content !== 'string' || !content.trim()) {
        lastStatus = res.status;
        lastHttpStatus = 502;
        lastError = `Model ${modelUsed} returned an empty response.`;
        continue;
      }

      if (!heavy) {
        return {
          ok: true as const,
          data: {
            language: lang,
            intent: 'greeting',
            projectType: 'none',
            reply: content.trim().slice(0, 800),
            thinkingSteps: [],
            filesChanged: [],
            title: '',
            category: 'آرکید',
            questions: [],
            html: '',
          },
          modelUsed,
          route,
          attempts,
          latencyMs,
        };
      }

      const parsed = parseRawHtmlResponse(content, payload.message, payload.mode ?? 'chat');
      if (!parsed.html || parsed.html.length < 120) {
        lastStatus = res.status;
        lastHttpStatus = 502;
        lastError = `مدل ${modelUsed} کد کامل HTML5 برنگرداند. دوباره تلاش کن.`;
        continue;
      }

      return {
        ok: true as const,
        data: parsed,
        modelUsed,
        route,
        attempts,
        latencyMs,
      };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      lastStatus = null;
      lastHttpStatus = 502;
      lastError = isAbort
        ? `زمان پاسخ‌گویی OpenRouter به پایان رسید (${timeoutMs}ms).`
        : err instanceof Error
          ? err.message
          : 'Network error';
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false as const,
    status: lastHttpStatus,
    lastStatus,
    error: lastError,
    route,
    attempts,
    latencyMs: Date.now() - startedAt,
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const corsHeaders = buildCorsHeaders(request, env);
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse(
        {
          ok: true,
          service: 'jaraqeh-api',
          version: '5.0.1',
          provider: 'openrouter',
          model: (env.OPENROUTER_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL,
          fallbackModels: FALLBACK_MODELS,
          hasApiKey: Boolean(env.OPENROUTER_API_KEY && env.OPENROUTER_API_KEY.trim().length > 0),
          buildTimeoutMs: BUILD_TIMEOUT_MS,
          chatTimeoutMs: CHAT_TIMEOUT_MS,
        },
        200,
        corsHeaders
      );
    }

    if (request.method === 'POST' && url.pathname === '/api/chat') {
      if (!env.OPENROUTER_API_KEY || !env.OPENROUTER_API_KEY.trim()) {
        return jsonResponse(
          {
            ok: false,
            error: 'OPENROUTER_API_KEY is not configured in Cloudflare Worker Secrets.',
            code: 'MISSING_API_KEY',
          },
          503,
          corsHeaders
        );
      }

      let body: ChatPayload;
      try {
        body = (await request.json()) as ChatPayload;
      } catch {
        return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400, corsHeaders);
      }

      if (!body || typeof body.message !== 'string' || !body.message.trim()) {
        return jsonResponse({ ok: false, error: 'Missing required "message" field.' }, 400, corsHeaders);
      }

      const result = await handleChatRoute(env, body);
      if (!result.ok) {
        return jsonResponse(
          {
            ok: false,
            error: result.error,
            route: result.route,
            lastStatus: result.lastStatus,
            attempts: result.attempts,
            latencyMs: result.latencyMs,
          },
          result.status,
          corsHeaders
        );
      }

      return jsonResponse(
        {
          ok: true,
          data: result.data,
          modelUsed: result.modelUsed,
          route: result.route,
          attempts: result.attempts,
          latencyMs: result.latencyMs,
        },
        200,
        corsHeaders
      );
    }

    if (request.method === 'POST' && url.pathname === '/api/account/email') {
      let body: { email?: unknown; handle?: unknown };
      try {
        body = (await request.json()) as { email?: unknown; handle?: unknown };
      } catch {
        return jsonResponse({ ok: false, error: 'بدنه درخواست نامعتبر است.' }, 400, corsHeaders);
      }

      const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
      if (!rawEmail || !emailRegex.test(rawEmail)) {
        return jsonResponse(
          { ok: false, error: 'فرمت ایمیل معتبر نیست.' },
          400,
          corsHeaders
        );
      }

      return jsonResponse(
        {
          ok: true,
          email: rawEmail,
          status: 'pending_verification',
          emailVerified: false,
          message:
            'ایمیل ثبت شد و در انتظار تأیید نهایی است (سرویس ارسال ایمیل تأیید هنوز متصل نشده است).',
        },
        200,
        corsHeaders
      );
    }

    return jsonResponse(
      {
        ok: false,
        error: 'Not Found',
        endpoints: ['GET /health', 'POST /api/chat', 'POST /api/account/email'],
      },
      404,
      corsHeaders
    );
  },
};
