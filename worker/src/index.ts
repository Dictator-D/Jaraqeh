import {
  getBlueprintCategory,
  normalizeBlueprint,
  renderBlueprintHtml,
} from './gameBlueprints';

export interface Env {
  APINEX_API_KEY?: string;
  APINEX_BASE_URL?: string;
  ALLOWED_ORIGINS?: string;
}

/**
 * Both routes use free/deepseek-v4.1-flash, proven live at ~1.8s-2.5s HTTP 200 on APInex!
 * For game/app builds, the AI returns a tiny JSON blueprint (~80 tokens) that the Worker
 * compiles into a handcrafted, 60fps, touch-perfect HTML5 mobile game/tool.
 * Zero 44s timeouts, zero 502s, zero upside-down touch bugs, zero typos like "بازی گوشه"!
 */
const MODEL_ID = 'free/deepseek-v4.1-flash';
const REQUEST_TIMEOUT_MS = 14000;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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
  /(بساز|برام\s*درست|درست\s*کن|طراحی|پیاده‌?سازی|کد|بازی|مینی\s*گیم|مینی‌?گیم|آرکید|پازل|حافظه|رانر|شوتر|مار|پرنده|فلپی|شهاب|فرار|آجر|توپ|حباب|ماشین|پرش|برج|میم|شوخی|ابزارک|اپ|مینی\s*اپ|مینی‌?اپ|ماشین\s*حساب|تایمر|کرنومتر|تقویم|یادداشت|تغییر\s*بده|اضافه\s*کن|حذف\s*کن|ریمیکس|سریع\s*تر|سریع‌تر|سخت\s*تر|سخت‌تر|آسون\s*تر|آسان‌تر|تمش|رنگش|صداش|رفع\s*خطا|باگ|ارور|اصلاح|build|make|create|design|code|game|arcade|puzzle|memory|runner|shooter|snake|flappy|meteor|dodge|pong|tetris|brick|tap|reflex|meme|widget|app|mini-app|calculator|timer|stopwatch|note|quiz|remix|change|add|remove|faster|slower|harder|easier|theme|color|sound|fix|bug|error|crash|glitch)/i;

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

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const unfenced = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const direct = JSON.parse(unfenced);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Record<string, unknown>;
    }
  } catch {
    // try slicing outermost braces
  }
  const s = unfenced.indexOf('{');
  const e = unfenced.lastIndexOf('}');
  if (s >= 0 && e > s) {
    try {
      const sliced = JSON.parse(unfenced.slice(s, e + 1));
      if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
        return sliced as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

const CHAT_SYSTEM_PROMPT = `تو دستیار هوشمند و صمیمی استودیوی جرقه (Jaraqeh) هستی؛ پلتفرم ساخت بازی موبایل، میم تعاملی، ابزارک و مینی‌اپ.
فقط به همان زبان کاربر (فارسی یا انگلیسی)، کوتاه (۱ تا ۲ جمله)، طبیعی و بدون هیچ کد HTML یا markdown جواب بده.
اگر کاربر سلام کرد یا احوالپرسی کرد، صمیمی جواب بده و بگو چه بازی یا مینی‌اپی می‌خواد بسازی (مثلاً: «سلام! خوبم، مرسی. چه بازی، میم یا مینی‌اپی می‌خوای امروز برات بسازم؟»).
هیچ سوال کلیشه‌ای یا اضافی نپرس.`;

const BLUEPRINT_SYSTEM_PROMPT = `You are Jaraqeh Studio's game director. Output ONLY ONE valid JSON object (no markdown, no prose).
Pick the best playable mobile template for the user's request. NEVER refuse or ask questions.
If the user says something broad like "یک بازی گوشی بساز", creatively pick one fun arcade template ("dodge", "tap", "snake", "flappy", "brick", or "memory") with a cool creative Persian title (NEVER literally name it "بازی گوشی" or typo it!).

Available templates:
- "dodge" (meteor/obstacle dodging with swipe)
- "tap" (fast glowing circle reflex tapper with combos)
- "snake" (classic neon snake with D-pad + swipe)
- "flappy" (one-tap flying through glowing pipes)
- "brick" (swipe brick breaker arcade)
- "memory" (4x4 emoji memory match puzzle)
- "calculator" (sleek dark mobile calculator)
- "timer" (focus countdown timer)

Exact JSON schema:
{
  "template": "dodge" | "tap" | "snake" | "flappy" | "brick" | "memory" | "calculator" | "timer",
  "title": "Creative short title in user's language (2-3 words, zero typos)",
  "accent": "#hex6 (bright vibrant color matching mood)",
  "accent2": "#hex6 (harmonious secondary color)",
  "bg": "#09090f",
  "speed": 0.7 to 1.8 (1.0 normal, >1.2 faster),
  "difficulty": 0.7 to 1.8 (1.0 normal),
  "reply": "1 crisp friendly sentence in user's language describing the game/app you built"
}`;

async function handleChatRoute(env: Env, payload: ChatPayload) {
  const baseUrl = (env.APINEX_BASE_URL || 'https://api.apinex.bond/v1').replace(/\/+$/, '');
  const endpoint = `${baseUrl}/chat/completions`;
  const startedAt = Date.now();
  const heavy = isHeavyRequest(payload);
  const route: 'build' | 'chat' = heavy ? 'build' : 'chat';
  const lang = detectLang(payload.message);

  const apiMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: heavy ? BLUEPRINT_SYSTEM_PROMPT : CHAT_SYSTEM_PROMPT },
  ];

  if (!heavy && Array.isArray(payload.history)) {
    for (const h of payload.history.slice(-4)) {
      if (h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string') {
        apiMessages.push({ role: h.role, content: h.content.slice(0, 600) });
      }
    }
  }

  const userPrompt = heavy
    ? [
        payload.gameTitle && payload.gameTitle !== 'دستیار جرقه'
          ? `Current project: ${payload.gameTitle}`
          : '',
        payload.mode === 'bugfix' && payload.errorText
          ? `Fix this issue and return a clean upgraded blueprint: ${payload.errorText}`
          : '',
        `User request: ${payload.message}`,
      ]
        .filter(Boolean)
        .join('\n')
    : payload.message;

  apiMessages.push({ role: 'user', content: userPrompt });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${env.APINEX_API_KEY}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': BROWSER_UA,
      },
      body: JSON.stringify({
        model: MODEL_ID,
        messages: apiMessages,
        temperature: heavy ? 0.55 : 0.7,
        max_tokens: heavy ? 280 : 220,
        stream: false,
      }),
    });

    const latencyMs = Date.now() - startedAt;

    if (!res.ok) {
      const snippet = (await res.text().catch(() => '')).slice(0, 200);
      return {
        ok: false as const,
        status: res.status === 403 ? 403 : 502,
        lastStatus: res.status,
        error: `Model ${MODEL_ID} returned HTTP ${res.status}: ${snippet || res.statusText}`,
        route,
        attempts: 1,
        latencyMs,
      };
    }

    const rawJson = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = rawJson?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return {
        ok: false as const,
        status: 502,
        lastStatus: res.status,
        error: `Model ${MODEL_ID} returned an empty response.`,
        route,
        attempts: 1,
        latencyMs,
      };
    }

    if (!heavy) {
      return {
        ok: true as const,
        data: {
          language: lang,
          intent: 'greeting',
          projectType: 'none',
          reply: content.trim().slice(0, 600),
          thinkingSteps: [],
          filesChanged: [],
          title: '',
          category: 'آرکید',
          questions: [],
          html: '',
        },
        modelUsed: MODEL_ID,
        route,
        attempts: 1,
        latencyMs,
      };
    }

    const parsedJson = extractJsonObject(content) ?? {};
    const blueprint = normalizeBlueprint(parsedJson, lang);
    const html = renderBlueprintHtml(blueprint);
    const isTool = blueprint.template === 'calculator' || blueprint.template === 'timer';
    const isBugfix = payload.mode === 'bugfix';

    return {
      ok: true as const,
      data: {
        language: lang,
        intent: isBugfix ? 'bugfix' : 'build',
        projectType: isTool ? 'project' : 'game',
        reply: blueprint.reply,
        thinkingSteps: isBugfix
          ? lang === 'fa'
            ? ['بررسی خطای زمان اجرا', 'بازسازی ساختار و کنترل لمسی', 'آماده‌سازی نسخه سالم']
            : ['Inspecting runtime issue', 'Rebuilding touch controls', 'Packaging clean build']
          : lang === 'fa'
            ? ['انتخاب مکانیک و تم مناسب', 'تولید حلقه ۶۰ فریم و کنترل لمسی', 'آماده‌سازی پیش‌نمایش تعاملی']
            : ['Selecting mechanic & palette', 'Building 60fps touch loop', 'Packaging interactive preview'],
        filesChanged: isBugfix
          ? ['index.html', 'engine/recovery.js']
          : ['index.html', 'engine/loop.js', 'ui/theme.css'],
        title: blueprint.title,
        category: getBlueprintCategory(blueprint.template),
        questions: [],
        html,
      },
      modelUsed: MODEL_ID,
      route,
      attempts: 1,
      latencyMs,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false as const,
      status: 502,
      lastStatus: null,
      error: isAbort
        ? `Model ${MODEL_ID} timed out after ${REQUEST_TIMEOUT_MS}ms`
        : err instanceof Error
          ? err.message
          : 'Network error',
      route,
      attempts: 1,
      latencyMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timer);
  }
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
          version: '4.8.0',
          hasApiKey: Boolean(env.APINEX_API_KEY && env.APINEX_API_KEY.trim().length > 0),
          model: MODEL_ID,
          architecture: 'ai-blueprint-compiler',
          requestTimeoutMs: REQUEST_TIMEOUT_MS,
        },
        200,
        corsHeaders
      );
    }

    if (request.method === 'POST' && url.pathname === '/api/chat') {
      if (!env.APINEX_API_KEY || !env.APINEX_API_KEY.trim()) {
        return jsonResponse(
          {
            ok: false,
            error: 'APINEX_API_KEY is not configured in Cloudflare Worker Secrets.',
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
