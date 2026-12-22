export interface Env {
  APINEX_API_KEY?: string;
  APINEX_BASE_URL?: string;
  ALLOWED_ORIGINS?: string;
}

/**
 * Heavy coding / game / project / bugfix routing queue (strongest first).
 */
const BUILD_FAILOVER_MODELS = [
  'free/claude-sonnet-4.6',
  'free/deepseek-v4-pro-0813',
  'free/deepseek-v4.1-flash',
  'free/glm-5.3-flash',
  'free/gemini-3.8-flash',
  'free/qwen4-35B-A3B',
  'free/minimax-m3.1-flash',
] as const;

/**
 * Light casual chat / greeting routing queue (fastest & lightest first to save strong quota).
 */
const CHAT_FAILOVER_MODELS = [
  'free/minimax-m3.1-flash',
  'free/qwen4-35B-A3B',
  'free/glm-5.3-flash',
  'free/deepseek-v4.1-flash',
  'free/gemini-3.8-flash',
  'free/deepseek-v4-pro-0813',
  'free/claude-sonnet-4.6',
] as const;

const PER_MODEL_TIMEOUT_MS = 4500;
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
  /^(سلام|درود|های|هی|سلامتی|سلام\s*خوبی|خوبی|چطوری|حالت\s*چطوره|چه\s*خبر|صبح\s*بخیر|شب\s*بخیر|ممنون|مرسی|دمت\s*گرم|عالیه|عالی\s*بود|خوبه|دستت\s*درد\s*نکنه|ایول|آفرین|hi|hello|hey|sup|yo|how\s*are\s*you|good\s*(morning|evening|night)|thanks|thank\s*you|thx|cool|nice)[\s!?.؟،]*$/i;

const BUILD_KEYWORD_RE =
  /(بساز|درست\s*کن|طراحی|پیاده‌?سازی|کد|بازی|مینی\s*گیم|مینی‌?گیم|آرکید|پازل|رانر|شوتر|توپ|حباب|ماشین|پرش|برج|میم|شوخی|ابزارک|اپ|مینی\s*اپ|مینی‌?اپ|ماشین\s*حساب|تایمر|کرنومتر|تقویم|یادداشت|تغییر\s*بده|اضافه\s*کن|حذف\s*کن|ریمیکس|سریع\s*تر|سریع‌تر|سخت\s*تر|سخت‌تر|آسون\s*تر|آسان‌تر|تمش|رنگش|صداش|رفع\s*خطا|باگ|ارور|اصلاح|build|make|create|design|code|game|arcade|puzzle|runner|shooter|meme|widget|app|mini-app|calculator|timer|stopwatch|note|quiz|remix|change|add|remove|faster|slower|harder|easier|theme|color|sound|fix|bug|error|crash|glitch)/i;

function isHeavyRequest(payload: ChatPayload): boolean {
  if (payload.mode === 'bugfix' || payload.mode === 'qa_followup') return true;
  const text = (payload.message || '').trim();
  if (!text) return false;
  if (CASUAL_RE.test(text)) return false;
  if (BUILD_KEYWORD_RE.test(text)) return true;
  // Existing HTML edit requests that aren't greetings go to the stronger coding queue
  if (payload.currentHtml && payload.currentHtml.trim().length > 40 && text.split(/\s+/).length > 4) {
    return true;
  }
  return false;
}

function selectModelQueue(payload: ChatPayload): readonly string[] {
  return isHeavyRequest(payload) ? BUILD_FAILOVER_MODELS : CHAT_FAILOVER_MODELS;
}

const SYSTEM_PROMPT = `تو دستیار هوشمند استودیوی جرقه (Jaraqeh) هستی؛ یک پلتفرم ساخت بازی، میم تعاملی، ابزارک و مینی‌اپ.
You are the intelligent assistant of Jaraqeh Studio (استودیوی جرقه), a platform for building mobile games, interactive memes, widgets, and mini-apps.

Always respond with ONE valid JSON object ONLY (no markdown fences, no extra prose outside JSON).

Exact JSON schema:
{
  "language": "fa" | "en",
  "intent": "greeting" | "thanks" | "help" | "casual" | "questions" | "build" | "bugfix",
  "projectType": "none" | "game" | "project",
  "reply": "Short, natural, friendly reply in the SAME language as the user.",
  "thinkingSteps": ["3 to 4 realistic short engineering steps in the user language (never echo raw user text). Empty array for casual chat."],
  "filesChanged": ["index.html", "app/main.js", "styles/theme.css"],
  "title": "Real creative project title matching the topic (NEVER raw greeting words like 'سلام' or 'Hi'). Empty string for casual chat.",
  "category": "آرکید" | "پازل" | "رفلکس",
  "questions": [
    {
      "id": "q1",
      "step": 1,
      "category": "gameplay",
      "title": "...",
      "subtitle": "...",
      "skipLabel": "رد کردن or Skip",
      "options": [
        { "id": "o1", "label": "...", "detail": "...", "summary": "..." },
        { "id": "o2", "label": "...", "detail": "...", "summary": "..." },
        { "id": "o3", "label": "...", "detail": "...", "summary": "..." },
        { "id": "o4", "label": "...", "detail": "...", "summary": "..." }
      ]
    },
    {
      "id": "q2",
      "step": 2,
      "category": "style",
      "title": "...",
      "subtitle": "...",
      "skipLabel": "رد کردن or Skip",
      "options": [
        { "id": "s1", "label": "...", "detail": "...", "summary": "..." },
        { "id": "s2", "label": "...", "detail": "...", "summary": "..." },
        { "id": "s3", "label": "...", "detail": "...", "summary": "..." },
        { "id": "s4", "label": "...", "detail": "...", "summary": "..." }
      ]
    }
  ],
  "html": "Complete standalone mobile-friendly HTML5 document (<!doctype html>...) with inline CSS and JS, responsive 100vw x 100vh, touch-friendly, zero external assets/CDNs, sleek dark UI. Include ONLY when intent is build or bugfix; otherwise empty string."
}

CRITICAL RULES:
1. Detect user language (Persian -> "fa", English -> "en") and respond naturally in that exact language.
2. **چت عادی (Casual chat — greetings, general questions, jokes, thanks):**
   - Set intent to "greeting" | "thanks" | "help" | "casual", projectType="none", title="", thinkingSteps=[], filesChanged=[], questions=[], html="".
   - Tone must be warm, short, and genuinely human (NEVER robotic phrases like «عالی بود، ممنون که گفتی» or «من آماده‌ام چطور می‌توانم کمکتان کنم»).
   - Know you are inside Jaraqeh Studio: for greetings like «سلام» / «Hi», respond naturally e.g. «سلام! چه بازی، میم یا مینی‌اپی می‌خوای امروز برات بسازم؟» or «Hey! What game, meme, or mini-app do you want to build today?».
   - NEVER build a game or invent a project title on casual chat!
3. **ساخت بازی (Game build — arcade, puzzle, runner, shooter, reflex, etc.):**
   - Set projectType="game". Focus on fun gameplay, smooth mobile touch/pointer controls, clear game loop, score tracking, win/lose states, instant restart, and smooth frame rate.
4. **ساخت پروژه غیراز بازی (Non-game project — interactive meme, widget, mini-app, calculator, timer, joke/chat, prank, poll, etc.):**
   - Set projectType="project". Focus on clean modern mobile UI, real utility or humor, smooth interactions, and DO NOT add unrelated game score systems, lives, or game-over screens!
5. **Pre-build questions:**
   - If isFirstMessage=true AND isNewGameSource=true AND mode="chat" AND the user genuinely asks to BUILD a new game/meme/widget/mini-app, set intent="questions", return EXACTLY 2 distinct 4-option questions tailored to that topic in the user's language, title="", and html="".
6. **Build / Edit / Bugfix execution:**
   - If mode="qa_followup" OR user is editing an existing project/remix OR explicitly asking to build directly after questions, set intent="build" and return a complete, working, self-contained HTML5 document in "html" with a real creative "title" matching the topic.
   - If mode="bugfix", analyze errorText and currentHtml, fix the root cause completely, set intent="bugfix", list repaired filesChanged, and return the working full "html".
7. Generated HTML must use touch/pointer events (pointerdown/pointermove/pointerup or click), sleek dark responsive styling, zero console errors, no alert()/confirm()/prompt(), and no external URLs.`;

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const unfenced = trimmed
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

  const start = unfenced.indexOf('{');
  const end = unfenced.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const sliced = JSON.parse(unfenced.slice(start, end + 1));
      if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
        return sliced as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function buildUserMessage(payload: ChatPayload): string {
  const parts: string[] = [];
  parts.push(`mode=${payload.mode ?? 'chat'}`);
  parts.push(`isFirstMessage=${Boolean(payload.isFirstMessage)}`);
  parts.push(`isNewGameSource=${Boolean(payload.isNewGameSource)}`);
  if (payload.gameTitle) parts.push(`gameTitle=${payload.gameTitle}`);
  if (payload.engineId) parts.push(`engineId=${payload.engineId}`);

  if (payload.qaAnswers && payload.qaAnswers.length > 0) {
    parts.push('User pre-build answers:');
    for (const qa of payload.qaAnswers) {
      parts.push(`- ${qa.question}: ${qa.answer}`);
    }
  }

  if (payload.mode === 'bugfix' && payload.errorText) {
    parts.push(`Runtime error to fix:\n${payload.errorText}`);
  }

  if (payload.currentHtml && payload.currentHtml.trim().length > 0) {
    parts.push(`Current HTML snapshot:\n${payload.currentHtml.slice(0, 14000)}`);
  }

  parts.push(`User message:\n${payload.message}`);
  return parts.join('\n\n');
}

interface AttemptFailure {
  model: string;
  status: number | null;
  reason: string;
  ms: number;
}

async function callApinexWithFailover(
  env: Env,
  payload: ChatPayload
): Promise<
  | {
      ok: true;
      data: Record<string, unknown>;
      modelUsed: string;
      route: 'build' | 'chat';
      attempts: number;
      latencyMs: number;
      failures: AttemptFailure[];
    }
  | {
      ok: false;
      status: number;
      error: string;
      route: 'build' | 'chat';
      lastStatus: number | null;
      attempts: number;
      latencyMs: number;
      failures: AttemptFailure[];
    }
> {
  const baseUrl = (env.APINEX_BASE_URL || 'https://api.apinex.bond/v1').replace(/\/+$/, '');
  const endpoint = `${baseUrl}/chat/completions`;
  const startedAt = Date.now();
  const failures: AttemptFailure[] = [];

  const heavy = isHeavyRequest(payload);
  const route: 'build' | 'chat' = heavy ? 'build' : 'chat';
  const modelQueue = selectModelQueue(payload);

  const apiMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: SYSTEM_PROMPT },
  ];

  if (Array.isArray(payload.history)) {
    for (const h of payload.history.slice(-6)) {
      if (h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string') {
        apiMessages.push({ role: h.role, content: h.content.slice(0, 1500) });
      }
    }
  }

  apiMessages.push({ role: 'user', content: buildUserMessage(payload) });

  for (let i = 0; i < modelQueue.length; i++) {
    const model = modelQueue[i];
    const attemptStart = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PER_MODEL_TIMEOUT_MS);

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
          model,
          messages: apiMessages,
          temperature: payload.mode === 'bugfix' ? 0.25 : heavy ? 0.6 : 0.7,
          max_tokens: heavy ? 4096 : 512,
        }),
      });

      const ms = Date.now() - attemptStart;

      if (!res.ok) {
        const snippet = (await res.text().catch(() => '')).slice(0, 180);
        const isWaf = res.status === 403 && /cloudflare|blocked|attention required/i.test(snippet);
        failures.push({
          model,
          status: res.status,
          reason: isWaf ? 'Cloudflare WAF 403 block' : `HTTP ${res.status}: ${snippet || res.statusText}`,
          ms,
        });
        continue;
      }

      const rawJson = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = rawJson?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        failures.push({
          model,
          status: res.status,
          reason: 'Empty completion content',
          ms,
        });
        continue;
      }

      const parsed = extractJsonObject(content);
      if (!parsed) {
        const fallbackData: Record<string, unknown> = {
          language: /[\u0600-\u06FF]/.test(content) ? 'fa' : 'en',
          intent: 'casual',
          projectType: 'none',
          reply: content.trim().slice(0, 1200),
          thinkingSteps: [],
          filesChanged: [],
          title: '',
          questions: [],
          html: '',
        };
        return {
          ok: true,
          data: fallbackData,
          modelUsed: model,
          route,
          attempts: i + 1,
          latencyMs: Date.now() - startedAt,
          failures,
        };
      }

      return {
        ok: true,
        data: parsed,
        modelUsed: model,
        route,
        attempts: i + 1,
        latencyMs: Date.now() - startedAt,
        failures,
      };
    } catch (err) {
      const ms = Date.now() - attemptStart;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      failures.push({
        model,
        status: null,
        reason: isAbort
          ? `Timeout after ${PER_MODEL_TIMEOUT_MS}ms`
          : err instanceof Error
            ? err.message
            : 'Network error',
        ms,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  const last = failures[failures.length - 1];
  return {
    ok: false,
    status: last?.status === 403 ? 403 : 502,
    error: `All ${modelQueue.length} models failed. Last error: ${last?.reason ?? 'Unknown error'}`,
    route,
    lastStatus: last?.status ?? null,
    attempts: failures.length,
    latencyMs: Date.now() - startedAt,
    failures,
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
          version: '4.5.1',
          hasApiKey: Boolean(env.APINEX_API_KEY && env.APINEX_API_KEY.trim().length > 0),
          modelsCount: BUILD_FAILOVER_MODELS.length,
          buildModels: BUILD_FAILOVER_MODELS,
          chatModels: CHAT_FAILOVER_MODELS,
          perModelTimeoutMs: PER_MODEL_TIMEOUT_MS,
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

      const result = await callApinexWithFailover(env, body);
      if (!result.ok) {
        return jsonResponse(
          {
            ok: false,
            error: result.error,
            route: result.route,
            lastStatus: result.lastStatus,
            attempts: result.attempts,
            latencyMs: result.latencyMs,
            failures: result.failures,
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
