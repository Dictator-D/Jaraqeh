export interface Env {
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  ALLOWED_ORIGINS?: string;
}

const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
/**
 * Benchmarked live on OpenRouter free tier (Dec 2026):
 * - nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free -> fast reasoning & complete HTML5
 * - nvidia/nemotron-3-ultra-550b-a55b:free             -> strong 550B fallback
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

const REQUEST_TIMEOUT_MS = 38000;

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
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept',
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

interface ActivityEvent {
  stage: 'worker' | 'connect' | 'reasoning' | 'retry' | 'parse' | 'ready' | 'error';
  status: 'active' | 'done' | 'warn' | 'error';
  label: string;
  detail?: string;
}

interface ParsedQuestionOption {
  id: string;
  label: string;
  detail: string;
  summary: string;
}

interface ParsedQuestion {
  id: string;
  step: 1 | 2;
  category: 'gameplay' | 'style';
  title: string;
  subtitle: string;
  skipLabel: string;
  options: ParsedQuestionOption[];
}

interface ParsedResultData {
  language: 'fa' | 'en';
  intent: 'chat' | 'questions' | 'build' | 'bugfix';
  projectType: 'none' | 'game' | 'project';
  reply: string;
  thinkingSteps: string[];
  filesChanged: string[];
  title: string;
  category: 'آرکید' | 'پازل' | 'رفلکس';
  questions: ParsedQuestion[];
  html: string;
}

function detectLang(text: string): 'fa' | 'en' {
  return /[\u0600-\u06FF]/.test(text) ? 'fa' : 'en';
}

/**
 * Unified, open-ended system prompt.
 * No hardcoded greeting/game regex locks — the AI itself freely interprets ANY request:
 * normal chat, general questions, clarifying Q&A (2 tailored questions with 4 options),
 * building any game/mini-app/tool/meme from scratch, editing existing code, or fixing bugs.
 */
const UNIFIED_SYSTEM_PROMPT = `You are the intelligent AI engineer inside Jaraqeh Studio (استودیوی جرقه), a platform for building mobile games, mini-apps, interactive tools, memes, and answering user questions.
Understand the user's ACTUAL intent freely from their message and context. Always reply in the user's language (Persian or English).

First line MUST be a single JSON metadata comment:
<!--JARAQEH:{...}-->

Choose the exact intent that best matches the user's request:
1. **intent="chat"** (casual conversation, greetings, thanks, general questions, brainstorming without asking to build yet):
   <!--JARAQEH:{"intent":"chat","language":"fa"|"en","projectType":"none","reply":"Natural helpful short reply in user language"}-->
   Do NOT output any HTML.

2. **intent="questions"** (ONLY when mode="chat", no currentHtml exists, AND the user wants to build a project whose core design is genuinely open-ended so 2 tailored choices will noticeably shape the exact result):
   Output EXACTLY 2 distinct, project-specific questions directly tailored to the user's real idea (4 specific options each, zero generic filler):
   <!--JARAQEH:{"intent":"questions","language":"fa"|"en","projectType":"game"|"project","reply":"Short lead-in in user language","questions":[{"id":"q1","step":1,"category":"gameplay","title":"...","subtitle":"...","skipLabel":"رد کردن","options":[{"id":"o1","label":"...","detail":"...","summary":"..."},{"id":"o2","label":"...","detail":"...","summary":"..."},{"id":"o3","label":"...","detail":"...","summary":"..."},{"id":"o4","label":"...","detail":"...","summary":"..."}]},{"id":"q2","step":2,"category":"style","title":"...","subtitle":"...","skipLabel":"رد کردن","options":[{"id":"s1","label":"...","detail":"...","summary":"..."},{"id":"s2","label":"...","detail":"...","summary":"..."},{"id":"s3","label":"...","detail":"...","summary":"..."},{"id":"s4","label":"...","detail":"...","summary":"..."}]}]}-->
   Do NOT output any HTML.

3. **intent="build"** (when the user gives a clear/specific project idea to build, when editing an existing project, when mode="qa_followup", or when the user asks you to build directly):
   Line 1:
   <!--JARAQEH:{"intent":"build","language":"fa"|"en","projectType":"game"|"project","title":"Short creative title matching the exact request","category":"آرکید"|"پازل"|"رفلکس","reply":"1 natural sentence describing what you built","filesChanged":["index.html","app/main.js","ui/styles.css"]}-->
   Line 2 onward:
   Complete standalone single-file HTML5 document starting with <!doctype html> and ending with </html> (no markdown fences).
   - Inline <style> and <script> only. ZERO external URLs/CDNs.
   - Sleek dark responsive mobile UI (100vw x 100vh, overflow: hidden, touch/pointer controls).
   - For games: DPR canvas or crisp DOM, smooth requestAnimationFrame loop, score, game-over, instant restart resetting all timers/state.
   - For tools/mini-apps/memes: real working UI with NO unrelated game-over/lives.
   - Wrap any localStorage access in try/catch (sandboxed iframe safe). Zero alert()/confirm()/prompt().

4. **intent="bugfix"** (when mode="bugfix" or the user reports a runtime error):
   Analyze errorText and currentHtml, fix the exact root cause, emit <!--JARAQEH:{"intent":"bugfix",...}--> followed by the complete repaired <!doctype html>...</html>.`;

function sanitizeQuestions(raw: unknown, lang: 'fa' | 'en'): ParsedQuestion[] {
  if (!Array.isArray(raw) || raw.length < 2) return [];
  const out: ParsedQuestion[] = [];
  for (let i = 0; i < 2; i++) {
    const q = raw[i] as Record<string, unknown> | null;
    if (!q || typeof q.title !== 'string' || !q.title.trim()) return [];
    if (!Array.isArray(q.options) || q.options.length < 4) return [];
    const options: ParsedQuestionOption[] = [];
    for (let j = 0; j < 4; j++) {
      const o = q.options[j] as Record<string, unknown> | null;
      if (!o || typeof o.label !== 'string' || !o.label.trim()) return [];
      const label = o.label.trim().slice(0, 48);
      options.push({
        id: typeof o.id === 'string' && o.id.trim() ? o.id.trim() : `q${i + 1}-o${j + 1}`,
        label,
        detail: typeof o.detail === 'string' ? o.detail.trim().slice(0, 90) : '',
        summary:
          typeof o.summary === 'string' && o.summary.trim() ? o.summary.trim().slice(0, 60) : label,
      });
    }
    out.push({
      id: typeof q.id === 'string' && q.id.trim() ? q.id.trim() : `q-${i + 1}`,
      step: i === 0 ? 1 : 2,
      category: i === 0 ? 'gameplay' : 'style',
      title: q.title.trim().slice(0, 90),
      subtitle:
        typeof q.subtitle === 'string' && q.subtitle.trim()
          ? q.subtitle.trim().slice(0, 110)
          : lang === 'fa'
            ? 'یک گزینه انتخاب کن یا رد شو'
            : 'Pick an option or skip',
      skipLabel:
        typeof q.skipLabel === 'string' && q.skipLabel.trim()
          ? q.skipLabel.trim()
          : lang === 'fa'
            ? 'رد کردن'
            : 'Skip',
      options,
    });
  }
  return out;
}

function parseModelOutput(
  raw: string,
  userMessage: string,
  mode: string
): { ok: true; data: ParsedResultData } | { ok: false; reason: string } {
  const lang = detectLang(userMessage);
  const unfenced = raw
    .trim()
    .replace(/^```(?:html|json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let meta: Record<string, unknown> = {};
  const metaMatch = unfenced.match(/<!--\s*JARAQEH\s*:\s*(\{[\s\S]*?\})\s*-->/i);
  if (metaMatch) {
    try {
      const parsedMeta = JSON.parse(metaMatch[1]);
      if (parsedMeta && typeof parsedMeta === 'object' && !Array.isArray(parsedMeta)) {
        meta = parsedMeta as Record<string, unknown>;
      }
    } catch {
      meta = {};
    }
  } else {
    // Some models may return a pure JSON object when intent is chat/questions
    const maybeStart = unfenced.indexOf('{');
    const maybeEnd = unfenced.lastIndexOf('}');
    if (maybeStart === 0 && maybeEnd > maybeStart && !/<!doctype\s+html/i.test(unfenced)) {
      try {
        const directJson = JSON.parse(unfenced.slice(maybeStart, maybeEnd + 1));
        if (directJson && typeof directJson === 'object' && !Array.isArray(directJson)) {
          meta = directJson as Record<string, unknown>;
        }
      } catch {
        // leave empty
      }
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

  const resLang: 'fa' | 'en' = meta.language === 'en' ? 'en' : meta.language === 'fa' ? 'fa' : lang;
  const rawIntent = String(meta.intent ?? (html ? (mode === 'bugfix' ? 'bugfix' : 'build') : 'chat'));
  const questions = sanitizeQuestions(meta.questions, resLang);

  // If the model asked to build/bugfix or returned partial HTML, verify HTML is actually complete
  if ((rawIntent === 'build' || rawIntent === 'bugfix' || htmlStart >= 0) && mode !== 'questions') {
    if (htmlStart >= 0 && (html.length < 200 || !/<\/html>/i.test(html))) {
      return {
        ok: false,
        reason:
          resLang === 'fa'
            ? 'کد HTML5 تولیدشده ناقص بود (تگ پایانی </html> دریافت نشد).'
            : 'Generated HTML5 was incomplete (missing closing </html>).',
      };
    }
    if ((rawIntent === 'build' || rawIntent === 'bugfix') && !html) {
      // Allow natural text reply if the model explained something without HTML during normal chat,
      // but reject empty builds on bugfix/qa_followup
      if (mode === 'bugfix' || mode === 'qa_followup') {
        return {
          ok: false,
          reason:
            resLang === 'fa'
              ? 'مدل کد کامل HTML5 برای ساخت/اصلاح برنگرداند.'
              : 'Model did not return complete HTML5 code.',
        };
      }
    }
  }

  let title =
    typeof meta.title === 'string' && meta.title.trim()
      ? meta.title.trim().slice(0, 48)
      : resLang === 'fa'
        ? 'پروژه جدید جرقه'
        : 'New Jaraqeh Project';
  if (!meta.title && html) {
    const tMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (tMatch && tMatch[1].trim()) {
      title = tMatch[1].trim().slice(0, 48);
    }
  }

  const rawCat = String(meta.category ?? '');
  const category: 'آرکید' | 'پازل' | 'رفلکس' =
    rawCat === 'پازل' ? 'پازل' : rawCat === 'رفلکس' ? 'رفلکس' : 'آرکید';

  const filesChanged = Array.isArray(meta.filesChanged)
    ? meta.filesChanged
        .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        .slice(0, 6)
    : html
      ? mode === 'bugfix'
        ? ['index.html', 'game/recovery.js']
        : ['index.html', 'app/main.js', 'ui/styles.css']
      : [];

  // Determine final validated intent
  let intent: 'chat' | 'questions' | 'build' | 'bugfix' = 'chat';
  if (rawIntent === 'questions' && questions.length === 2 && !html) {
    intent = 'questions';
  } else if (html && (mode === 'bugfix' || rawIntent === 'bugfix')) {
    intent = 'bugfix';
  } else if (html) {
    intent = 'build';
  } else {
    intent = 'chat';
  }

  const cleanedTextWithoutComment = unfenced
    .replace(/<!--\s*JARAQEH\s*:[\s\S]*?-->/gi, '')
    .trim();

  const reply =
    typeof meta.reply === 'string' && meta.reply.trim()
      ? meta.reply.trim().slice(0, 800)
      : intent === 'build'
        ? resLang === 'fa'
          ? `«${title}» آماده شد! روی کارت پیش‌نمایش پایین بزن تا اجراش کنی.`
          : `"${title}" is ready! Tap the preview card below to play.`
        : intent === 'bugfix'
          ? resLang === 'fa'
            ? 'مشکل شناسایی و اصلاح شد. نسخه جدید روی کارت پیش‌نمایش آماده است.'
            : 'Bug fixed! The updated build is ready in the preview card below.'
          : intent === 'questions'
            ? resLang === 'fa'
              ? 'برای اینکه دقیقاً مطابق ایده‌ت بسازم، این دو سوال کوتاه رو انتخاب کن:'
              : 'Pick these two quick options so I build it exactly your way:'
            : cleanedTextWithoutComment.slice(0, 800);

  if (!reply && !html && questions.length === 0) {
    return {
      ok: false,
      reason: resLang === 'fa' ? 'پاسخ مدل خالی بود.' : 'Model returned an empty response.',
    };
  }

  const projectType: 'none' | 'game' | 'project' =
    meta.projectType === 'game' || meta.projectType === 'project'
      ? meta.projectType
      : html
        ? 'game'
        : 'none';

  return {
    ok: true,
    data: {
      language: resLang,
      intent,
      projectType,
      reply,
      thinkingSteps: [],
      filesChanged,
      title: html ? title : '',
      category,
      questions: intent === 'questions' ? questions : [],
      html,
    },
  };
}

function buildUserMessage(payload: ChatPayload): string {
  const parts: string[] = [];
  parts.push(`mode=${payload.mode ?? 'chat'}`);
  if (payload.isFirstMessage !== undefined) {
    parts.push(`isFirstMessage=${Boolean(payload.isFirstMessage)}`);
  }
  if (payload.gameTitle && payload.gameTitle !== 'دستیار جرقه') {
    parts.push(`activeProjectTitle=${payload.gameTitle}`);
  }
  if (payload.qaAnswers && payload.qaAnswers.length > 0) {
    parts.push('User selected preferences (build immediately now):');
    for (const qa of payload.qaAnswers) {
      parts.push(`- ${qa.question}: ${qa.answer}`);
    }
  }
  if (payload.mode === 'bugfix' && payload.errorText) {
    parts.push(`Runtime error to fix:\n${payload.errorText}`);
  }
  if (payload.currentHtml && payload.currentHtml.trim().length > 0) {
    parts.push(`Current HTML snapshot to edit/fix:\n${payload.currentHtml.slice(0, 12000)}`);
  }
  parts.push(`User message:\n${payload.message}`);
  return parts.join('\n\n');
}

async function runOpenRouterFlow(
  env: Env,
  payload: ChatPayload,
  onEvent: (event: ActivityEvent) => void
) {
  const startedAt = Date.now();
  const mode = payload.mode ?? 'chat';
  const lang = detectLang(payload.message);

  onEvent({
    stage: 'worker',
    status: 'done',
    label:
      lang === 'fa'
        ? 'درخواست به سرور واسط (jaraqeh-api) رسید'
        : 'Request reached jaraqeh-api Worker',
  });

  const apiMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: UNIFIED_SYSTEM_PROMPT },
  ];

  if (Array.isArray(payload.history)) {
    for (const h of payload.history.slice(-6)) {
      if (h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string') {
        apiMessages.push({ role: h.role, content: h.content.slice(0, 900) });
      }
    }
  }

  apiMessages.push({
    role: 'user',
    content: buildUserMessage(payload),
  });

  const configured = env.OPENROUTER_MODEL?.trim();
  const queue: string[] =
    configured && configured !== 'openrouter/free'
      ? [configured, ...FALLBACK_MODELS.filter((m) => m !== configured)]
      : [...FALLBACK_MODELS];

  let lastStatus: number | null = null;
  let lastError = lang === 'fa' ? 'ارتباط با OpenRouter ناموفق بود.' : 'OpenRouter request failed.';
  let lastHttpStatus = 502;
  let attempts = 0;

  for (let i = 0; i < queue.length; i++) {
    attempts = i + 1;
    const currentModel = queue[i];
    const shortName = currentModel.split('/').pop() ?? currentModel;

    onEvent({
      stage: 'connect',
      status: 'active',
      label:
        lang === 'fa'
          ? `اتصال به OpenRouter و بررسی مدل (${shortName})...`
          : `Connecting to OpenRouter (${shortName})...`,
      detail: `تلاش ${attempts} از ${queue.length}`,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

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
          temperature: mode === 'bugfix' ? 0.25 : 0.55,
          max_tokens: 3400,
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
          onEvent({
            stage: 'error',
            status: 'error',
            label:
              res.status === 429
                ? lang === 'fa'
                  ? 'محدودیت نرخ درخواست OpenRouter (HTTP 429)'
                  : 'OpenRouter rate limit hit (HTTP 429)'
                : lang === 'fa'
                  ? `خطای دسترسی به OpenRouter (HTTP ${res.status})`
                  : `OpenRouter auth error (HTTP ${res.status})`,
            detail: lastError,
          });
          return {
            ok: false as const,
            status: lastHttpStatus,
            lastStatus,
            error: lastError,
            attempts,
            latencyMs,
          };
        }

        onEvent({
          stage: 'retry',
          status: 'warn',
          label:
            lang === 'fa'
              ? `مدل ${shortName} خطای ${res.status} داد؛ انتقال به مدل بعدی...`
              : `Model ${shortName} returned ${res.status}; trying next...`,
        });
        continue;
      }

      const rawJson = (await res.json()) as {
        model?: string;
        choices?: Array<{
          message?: {
            content?: string;
            reasoning?: string;
            reasoning_content?: string;
          };
        }>;
        error?: { message?: string; code?: number };
      };

      if (rawJson?.error) {
        lastStatus = rawJson.error.code ?? null;
        lastHttpStatus = 502;
        lastError = rawJson.error.message || 'OpenRouter error response';
        onEvent({
          stage: 'retry',
          status: 'warn',
          label:
            lang === 'fa'
              ? `پاسخ خطا از ${shortName}؛ تلاش با مدل بعدی...`
              : `Error from ${shortName}; trying next model...`,
          detail: lastError.slice(0, 120),
        });
        continue;
      }

      const msg = rawJson?.choices?.[0]?.message;
      const content = msg?.content;
      const reasoningRaw = msg?.reasoning_content ?? msg?.reasoning ?? '';
      const modelUsed =
        typeof rawJson?.model === 'string' && rawJson.model ? rawJson.model : currentModel;

      if (typeof reasoningRaw === 'string' && reasoningRaw.trim()) {
        const preview = reasoningRaw.trim().replace(/\s+/g, ' ').slice(0, 140);
        onEvent({
          stage: 'reasoning',
          status: 'done',
          label: lang === 'fa' ? 'تحلیل داخلی مدل دریافت شد' : 'Received model reasoning trace',
          detail: preview,
        });
      }

      if (typeof content !== 'string' || !content.trim()) {
        lastStatus = res.status;
        lastHttpStatus = 502;
        lastError =
          lang === 'fa'
            ? `مدل ${modelUsed} پاسخ خالی برگرداند.`
            : `Model ${modelUsed} returned an empty response.`;
        onEvent({
          stage: 'retry',
          status: 'warn',
          label:
            lang === 'fa'
              ? `مدل ${shortName} پاسخ خالی داد؛ تلاش با مدل بعدی...`
              : `${shortName} returned empty output; trying next...`,
        });
        continue;
      }

      onEvent({
        stage: 'parse',
        status: 'active',
        label:
          lang === 'fa'
            ? 'دریافت و تحلیل ساختار پاسخ (متن، سوالات اختصاصی یا کد پروژه)...'
            : 'Parsing response structure (chat, custom Q&A, or HTML5 code)...',
        detail: `${latencyMs}ms`,
      });

      const parsed = parseModelOutput(content, payload.message, mode);
      if (!parsed.ok) {
        lastStatus = res.status;
        lastHttpStatus = 502;
        lastError = parsed.reason;
        onEvent({
          stage: 'retry',
          status: 'warn',
          label:
            lang === 'fa'
              ? `ساختار خروجی ناقص بود؛ تلاش با مدل بعدی...`
              : `Incomplete output structure; trying next model...`,
          detail: parsed.reason,
        });
        continue;
      }

      const readyLabel =
        parsed.data.intent === 'questions'
          ? lang === 'fa'
            ? 'آماده‌سازی کادر سوالات اختصاصی متناسب با ایده شما'
            : 'Preparing tailored questions for your idea'
          : parsed.data.intent === 'build' || parsed.data.intent === 'bugfix'
            ? lang === 'fa'
              ? `آماده‌سازی پیش‌نمایش زنده «${parsed.data.title}»`
              : `Preparing live preview for "${parsed.data.title}"`
            : lang === 'fa'
              ? 'پاسخ آماده نمایش است'
              : 'Response ready';

      onEvent({
        stage: 'ready',
        status: 'done',
        label: readyLabel,
      });

      return {
        ok: true as const,
        data: parsed.data,
        modelUsed,
        attempts,
        latencyMs,
      };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      lastStatus = null;
      lastHttpStatus = 502;
      lastError = isAbort
        ? lang === 'fa'
          ? `زمان انتظار مدل ${shortName} تمام شد (${REQUEST_TIMEOUT_MS}ms).`
          : `Model ${shortName} timed out (${REQUEST_TIMEOUT_MS}ms).`
        : err instanceof Error
          ? err.message
          : 'Network error';

      if (i < queue.length - 1) {
        onEvent({
          stage: 'retry',
          status: 'warn',
          label:
            lang === 'fa'
              ? `زمان مدل ${shortName} تمام شد؛ تلاش با مدل بعدی...`
              : `${shortName} timed out; trying next model...`,
        });
      }
    } finally {
      clearTimeout(timer);
    }
  }

  onEvent({
    stage: 'error',
    status: 'error',
    label:
      lang === 'fa'
        ? 'دریافت پاسخ معتبر از تمام مدل‌های OpenRouter ناموفق بود'
        : 'All OpenRouter model attempts failed',
    detail: lastError,
  });

  return {
    ok: false as const,
    status: lastHttpStatus,
    lastStatus,
    error: lastError,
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
          version: '5.1.0',
          provider: 'openrouter',
          streaming: 'sse',
          model: (env.OPENROUTER_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL,
          fallbackModels: FALLBACK_MODELS,
          hasApiKey: Boolean(env.OPENROUTER_API_KEY && env.OPENROUTER_API_KEY.trim().length > 0),
          requestTimeoutMs: REQUEST_TIMEOUT_MS,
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

      const wantsStream = (request.headers.get('Accept') || '').includes('text/event-stream');

      if (!wantsStream) {
        const result = await runOpenRouterFlow(env, body, () => {});
        if (!result.ok) {
          return jsonResponse(
            {
              ok: false,
              error: result.error,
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
            attempts: result.attempts,
            latencyMs: result.latencyMs,
          },
          200,
          corsHeaders
        );
      }

      // Real-time Server-Sent Events stream
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const encoder = new TextEncoder();

      const writeEvent = async (eventName: string, data: unknown) => {
        try {
          await writer.write(encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // client disconnected
        }
      };

      void (async () => {
        try {
          const result = await runOpenRouterFlow(env, body, (ev) => {
            void writeEvent('status', ev);
          });
          if (!result.ok) {
            await writeEvent('error', {
              ok: false,
              error: result.error,
              lastStatus: result.lastStatus,
              attempts: result.attempts,
              latencyMs: result.latencyMs,
            });
          } else {
            await writeEvent('result', {
              ok: true,
              data: result.data,
              modelUsed: result.modelUsed,
              attempts: result.attempts,
              latencyMs: result.latencyMs,
            });
          }
        } finally {
          try {
            await writer.close();
          } catch {
            // ignore
          }
        }
      })();

      return new Response(readable, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          ...corsHeaders,
        },
      });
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
