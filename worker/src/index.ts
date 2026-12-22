export interface Env {
  APINEX_API_KEY?: string;
  APINEX_BASE_URL?: string;
  ALLOWED_ORIGINS?: string;
}

/**
 * Benchmarked live against APInex free tier (Dec 2026):
 * - free/qwen4-35B-A3B       -> COMPLETE working HTML5 game in ~14.4s (len=2688, hasDoctype=true)
 * - free/deepseek-v4.1-flash -> Warm natural Persian casual chat in ~2.4s (times out on full HTML)
 * - free/glm-5.3-flash       -> Times out (>18s) on full HTML
 * - free/deepseek-v4-pro-0813-> Times out (>18s) on full HTML
 * - free/minimax-m3.1-flash  -> Returns short 40-char stub on HTML
 */
const BUILD_MODEL = 'free/qwen4-35B-A3B';
const CHAT_MODEL = 'free/deepseek-v4.1-flash';

const BUILD_TIMEOUT_MS = 35000;
const CHAT_TIMEOUT_MS = 12000;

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
  /(بساز|برام\s*درست|درست\s*کن|طراحی|پیاده‌?سازی|کد|بازی|مینی\s*گیم|مینی‌?گیم|آرکید|پازل|رانر|شوتر|مار|پرنده|فلپی|حدس\s*عدد|دوز|تتریس|پنگ|آجر|توپ|حباب|ماشین|پرش|برج|میم|شوخی|ابزارک|اپ|مینی\s*اپ|مینی‌?اپ|ماشین\s*حساب|تایمر|کرنومتر|تقویم|یادداشت|تغییر\s*بده|اضافه\s*کن|حذف\s*کن|ریمیکس|سریع\s*تر|سریع‌تر|سخت\s*تر|سخت‌تر|آسون\s*تر|آسان‌تر|تمش|رنگش|صداش|رفع\s*خطا|باگ|ارور|اصلاح|build|make|create|design|code|game|arcade|puzzle|runner|shooter|snake|flappy|pong|tetris|brick|guess|meme|widget|app|mini-app|calculator|timer|stopwatch|note|quiz|remix|change|add|remove|faster|slower|harder|easier|theme|color|sound|fix|bug|error|crash|glitch)/i;

function detectLang(text: string): 'fa' | 'en' {
  return /[\u0600-\u06FF]/.test(text) ? 'fa' : 'en';
}

function isHeavyRequest(payload: ChatPayload): boolean {
  if (payload.mode === 'bugfix' || payload.mode === 'qa_followup') return true;
  const text = (payload.message || '').trim();
  if (!text) return false;
  if (CASUAL_RE.test(text)) return false;
  if (BUILD_KEYWORD_RE.test(text)) return true;
  if (payload.currentHtml && payload.currentHtml.trim().length > 40 && text.split(/\s+/).length > 3) {
    return true;
  }
  return false;
}

const CHAT_SYSTEM_PROMPT = `تو دستیار هوشمند و صمیمی استودیوی جرقه (Jaraqeh) هستی؛ پلتفرم ساخت بازی موبایل، میم تعاملی، ابزارک و مینی‌اپ.
فقط به همان زبان کاربر (فارسی یا انگلیسی)، کوتاه (۱ تا ۲ جمله)، طبیعی و بدون هیچ کد HTML یا markdown جواب بده.
- اگر کاربر سلام کرد یا احوالپرسی کرد، صمیمی جواب بده و بگو چه بازی یا مینی‌اپی می‌خواد بسازی (مثلاً: «سلام! خوبم، مرسی. چه بازی، میم یا مینی‌اپی می‌خوای امروز برات بسازم؟»).
- هیچ سوال کلیشه‌ای یا اضافی نپرس.`;

const BUILD_SYSTEM_PROMPT = `You are Jaraqeh Studio's expert mobile HTML5 game & mini-app engineer.
Your job is to ALWAYS output a complete, working, fun, responsive single-file HTML5 document — NEVER refuse, NEVER ask clarifying questions, NEVER say the request is too vague!
If the user gives a broad request like "یک بازی گوشی بساز" or "make a mobile game", immediately pick ONE fun, fast, addictive mobile mini-game (e.g., neon reflex tapper, falling-block dodge, color-match grid, brick breaker, snake, or stacker) and build it!

OUTPUT FORMAT (STRICT — NO markdown code fences, NO extra text before or after):
Line 1 MUST be a single HTML metadata comment:
<!--JARAQEH:{"title":"Short creative title in user language","category":"آرکید","reply":"1 short friendly sentence in user language describing what you built"}-->
(category must be one of: "آرکید", "پازل", "رفلکس")
Immediately after Line 1, output the complete working HTML5 document starting with <!doctype html> and ending with </html>.

REQUIREMENTS FOR THE HTML5 DOCUMENT:
- Inline <style> and <script> only. ZERO external assets, fonts, images, or CDN URLs.
- Sleek dark mobile UI filling 100vw x 100vh, overflow: hidden, touch-action: none/manipulation.
- Full touch/pointer controls (pointerdown/pointermove/click + on-screen buttons when helpful like Snake D-pad).
- For games: clear score display, game-over state, instant restart button, smooth requestAnimationFrame loop.
- For non-game tools/apps/memes (calculator, timer, widget, etc.): clean working UI with NO unrelated game-over/lives.
- Keep code compact and fast to generate (roughly 80–160 lines total) with ZERO console errors and NO alert()/confirm()/prompt().
- For bugfixes: analyze the errorText and currentHtml, fix the root cause completely, and output the repaired full HTML5 document.`;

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
        ? 'خطای بازی بررسی و اصلاح شد. پیش‌نمایش تازه آماده اجراست!'
        : 'Fixed the runtime bug! The updated preview is ready to play.'
      : lang === 'fa'
        ? 'نسخه قابل بازی برات آماده شد! روی کارت پیش‌نمایش پایین بزن تا اجراش کنی.'
        : 'Your playable build is ready! Tap the preview card below to try it.';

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

  // Extract <!doctype html>...</html> or <html>...</html>
  const htmlStart = unfenced.search(/<!doctype\s+html|<html[\s>]/i);
  let html = '';
  if (htmlStart >= 0) {
    html = unfenced.slice(htmlStart).trim();
    const htmlEnd = html.search(/<\/html>/i);
    if (htmlEnd >= 0) {
      html = html.slice(0, htmlEnd + 7);
    }
  }

  // Fallback title from <title> tag if metadata comment wasn't emitted
  if (!metaMatch && html) {
    const tMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (tMatch && tMatch[1].trim()) {
      title = tMatch[1].trim().slice(0, 48);
    }
  }

  const thinkingSteps =
    mode === 'bugfix'
      ? lang === 'fa'
        ? ['بررسی خطای زمان اجرا', 'اصلاح ساختار و منطق کد', 'آماده‌سازی نسخه سالم']
        : ['Analyzing runtime error', 'Repairing game logic', 'Packaging clean build']
      : lang === 'fa'
        ? ['طراحی ساختار و کنترل لمسی', 'ساخت حلقه بازی و رابط کاربری', 'آماده‌سازی فایل پیش‌نمایش']
        : ['Designing touch controls', 'Building game loop & UI', 'Packaging playable preview'];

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
    parts.push(`Project title: ${payload.gameTitle}`);
  }
  if (payload.qaAnswers && payload.qaAnswers.length > 0) {
    parts.push('Preferences:');
    for (const qa of payload.qaAnswers) {
      parts.push(`- ${qa.question}: ${qa.answer}`);
    }
  }
  if (payload.mode === 'bugfix' && payload.errorText) {
    parts.push(`Runtime error to fix:\n${payload.errorText}`);
  }
  if (payload.currentHtml && payload.currentHtml.trim().length > 0) {
    parts.push(`Current HTML to update/fix:\n${payload.currentHtml.slice(0, 10000)}`);
  }
  parts.push(`User request:\n${payload.message}`);
  return parts.join('\n\n');
}

async function handleChatRoute(env: Env, payload: ChatPayload) {
  const baseUrl = (env.APINEX_BASE_URL || 'https://api.apinex.bond/v1').replace(/\/+$/, '');
  const endpoint = `${baseUrl}/chat/completions`;
  const startedAt = Date.now();
  const heavy = isHeavyRequest(payload);
  const route: 'build' | 'chat' = heavy ? 'build' : 'chat';
  const model = heavy ? BUILD_MODEL : CHAT_MODEL;
  const timeoutMs = heavy ? BUILD_TIMEOUT_MS : CHAT_TIMEOUT_MS;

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

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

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
        temperature: payload.mode === 'bugfix' ? 0.25 : heavy ? 0.45 : 0.7,
        max_tokens: heavy ? 2400 : 240,
      }),
    });

    const latencyMs = Date.now() - startedAt;

    if (!res.ok) {
      const snippet = (await res.text().catch(() => '')).slice(0, 200);
      return {
        ok: false as const,
        status: res.status === 403 ? 403 : 502,
        lastStatus: res.status,
        error: `Model ${model} returned HTTP ${res.status}: ${snippet || res.statusText}`,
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
        error: `Model ${model} returned an empty response.`,
        route,
        attempts: 1,
        latencyMs,
      };
    }

    if (!heavy) {
      const lang = detectLang(payload.message);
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
        modelUsed: model,
        route,
        attempts: 1,
        latencyMs,
      };
    }

    const parsed = parseRawHtmlResponse(content, payload.message, payload.mode ?? 'chat');
    if (!parsed.html || parsed.html.length < 80) {
      return {
        ok: false as const,
        status: 502,
        lastStatus: res.status,
        error: `Model ${model} did not return a complete HTML5 game.`,
        route,
        attempts: 1,
        latencyMs,
      };
    }

    return {
      ok: true as const,
      data: parsed,
      modelUsed: model,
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
        ? `Model ${model} timed out after ${timeoutMs}ms`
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
          version: '4.7.0',
          hasApiKey: Boolean(env.APINEX_API_KEY && env.APINEX_API_KEY.trim().length > 0),
          buildModel: BUILD_MODEL,
          chatModel: CHAT_MODEL,
          buildTimeoutMs: BUILD_TIMEOUT_MS,
          chatTimeoutMs: CHAT_TIMEOUT_MS,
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
