import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  EngineId,
  GameConfig,
  GameItem,
  TweakableMiniGameEngine,
} from '../types/app';
import { createMiniGameEngine } from '../games/registry';
import {
  agentChatService,
  type AgentActivityEvent,
  type AgentChatResponse,
} from '../services/agentChatService';
import {
  applyPreBuildAnswers,
  type PreBuildOption,
  type PreBuildQuestion,
  type PromptLanguage,
} from '../services/preBuildQuestionService';
import { formatGameHandleTag } from '../services/remixPromptAdapter';
import { generateAutoCover } from '../services/coverService';
import { validateAndDiagnoseGame } from '../services/errorDetector';
import { normalizeRemixTitle } from '../services/titleUtils';
import { soundService } from '../services/soundService';
import { useVisualViewportInset } from '../hooks/useVisualViewportInset';
import {
  ArrowUpIcon,
  CloseIcon,
  PlayIcon,
  RestartIcon,
} from './Icons';
import { GamePosterArtwork } from './GamePosterArtwork';
import { ErrorBoundary } from './ErrorBoundary';
import { PreBuildQuestionFlow } from './PreBuildQuestionFlow';
import { HybridSandboxFrame } from './HybridSandboxFrame';

export interface EditorTarget {
  source: 'chat' | 'remix' | 'draft' | 'template';
  id: string;
  title: string;
  caption: string;
  hint: string;
  engineId: EngineId;
  posterVariant: string;
  coverImage?: string;
  category: GameItem['category'];
  config: GameConfig;
  customHtml?: string;
  sourceGameId?: string;
  firstPromptAsked?: boolean;
  initialPrompt?: string;
}

export interface EditorSubmitPayload {
  existingDraftId?: string;
  sourceGameId?: string;
  isRemix: boolean;
  title: string;
  caption: string;
  hint: string;
  engineId: EngineId;
  posterVariant: string;
  coverImage?: string;
  category: GameItem['category'];
  config: GameConfig;
  customHtml?: string;
  buildPrompt?: string;
  firstPromptAsked: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'agent' | 'thinking' | 'bug' | 'error';
  text: string;
  thinkingSteps?: string[];
  activeStepIndex?: number;
  activityLog?: AgentActivityEvent[];
  modifiedFiles?: string[];
  modelUsed?: string;
  attempts?: number;
  latencyMs?: number;
  notice?: string;
  retryText?: string;
  retryOptions?: { forceBugFix?: boolean; errorText?: string };
  previewCard?: {
    title: string;
    coverImage?: string;
    posterVariant: string;
    config: GameConfig;
    engineId: EngineId;
    customHtml?: string;
  };
  bugError?: string;
  fixed?: boolean;
}

interface GameEditorViewProps {
  open: boolean;
  target: EditorTarget | null;
  springEnabled: boolean;
  userHandle: string;
  onClose: () => void;
  onAutoSaveDraft: (payload: EditorSubmitPayload) => string;
  onOpenPublish: (payload: {
    draftId?: string;
    title: string;
    caption: string;
    hint: string;
    engineId: EngineId;
    posterVariant: string;
    coverImage?: string;
    category: GameItem['category'];
    config: GameConfig;
    customHtml?: string;
    isRemix?: boolean;
  }) => void;
  onToast: (message: string) => void;
}

/**
 * Full-Screen Agentic Chat Game Editor with Hybrid Engine (V4.5)
 * - Connects to Cloudflare Worker (`POST /api/chat`) with 7-model APInex failover
 * - Runs ANY AI-generated HTML/CSS/JS game, meme, widget, or mini-app safely
 *   inside HybridSandboxFrame (`sandbox="allow-scripts"`, no allow-same-origin)
 * - Gracefully reports when Worker/key is unconfigured without crashing
 * - Sends real sandbox runtime errors back to the AI agent for genuine bug fixes
 */
export const GameEditorView = memo(function GameEditorView({
  open,
  target,
  springEnabled,
  userHandle,
  onClose,
  onAutoSaveDraft,
  onOpenPublish,
  onToast,
}: GameEditorViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [draftId, setDraftId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GameItem['category']>('آرکید');
  const [engineId, setEngineId] = useState<EngineId>('spark-bounce');
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [customHtml, setCustomHtml] = useState<string | undefined>(undefined);
  const [coverImage, setCoverImage] = useState<string | undefined>(undefined);
  const [firstBuildAsked, setFirstBuildAsked] = useState(false);
  const [hasProject, setHasProject] = useState(false);

  // Bottom-to-top live Preview Sheet state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewSeed, setPreviewSeed] = useState(0);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // 2-step bilingual Pre-Build Q&A (triggers ONLY for new game build on first prompt)
  const [qaOpen, setQaOpen] = useState(false);
  const [qaLang, setQaLang] = useState<PromptLanguage>('fa');
  const [qaQuestions, setQaQuestions] = useState<[PreBuildQuestion, PreBuildQuestion] | null>(null);
  const [pendingBuildResponse, setPendingBuildResponse] = useState<AgentChatResponse | null>(null);
  const [pendingPromptText, setPendingPromptText] = useState('');

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TweakableMiniGameEngine | null>(null);
  const timersRef = useRef<number[]>([]);
  const initialAutoSentRef = useRef<string | null>(null);
  const keyboardInset = useVisualViewportInset(open);

  const gameHandleTag = useMemo(
    () => (hasProject && target && title && title !== 'دستیار جرقه' ? formatGameHandleTag(title) : ''),
    [hasProject, target, title]
  );

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: springEnabled ? 'smooth' : 'auto' });
  }, [messages, isThinking, springEnabled]);

  const appendBugMessage = useCallback((errMsg: string) => {
    setPreviewError(errMsg);
    setMessages((prev) => {
      if (prev.some((m) => m.role === 'bug' && !m.fixed && m.bugError === errMsg)) {
        return prev;
      }
      return [
        ...prev,
        {
          id: `bug-${Date.now()}`,
          role: 'bug',
          text: 'بازی یه باگی داره، می‌خوای رفعش کنم؟',
          bugError: errMsg,
          fixed: false,
        },
      ];
    });
  }, []);

  const commitDraftAutoSave = useCallback(
    (params: {
      nextConfig: GameConfig;
      nextTitle: string;
      nextCategory: GameItem['category'];
      nextEngineId: EngineId;
      nextHtml?: string;
      nextCover?: string;
      asked: boolean;
      promptUsed?: string;
    }) => {
      if (!target) return undefined;
      const savedId = onAutoSaveDraft({
        existingDraftId: draftId,
        sourceGameId: target.sourceGameId ?? (target.source === 'remix' ? target.id : undefined),
        isRemix: target.source === 'remix',
        title: params.nextTitle,
        caption: target.caption || `ساخته‌شده توسط @${userHandle}`,
        hint: target.hint,
        engineId: params.nextEngineId,
        posterVariant: target.posterVariant,
        coverImage: params.nextCover,
        category: params.nextCategory,
        config: params.nextConfig,
        customHtml: params.nextHtml,
        buildPrompt: params.promptUsed,
        firstPromptAsked: params.asked,
      });
      setDraftId(savedId);
      return savedId;
    },
    [target, draftId, onAutoSaveDraft, userHandle]
  );

  const buildCompactHistory = useCallback(
    () =>
      messages
        .filter((m): m is ChatMessage & { role: 'user' | 'agent' } => m.role === 'user' || m.role === 'agent')
        .slice(-6)
        .map((m) => ({
          role: m.role === 'user' ? ('user' as const) : ('assistant' as const),
          content: m.text,
        })),
    [messages]
  );

  // Run animated thinking progression inside chat then append final agent message
  const streamAgentResponse = useCallback(
    (res: AgentChatResponse, rawPrompt: string) => {
      if (!target) return;
      const steps = res.thinkingSteps;

      if (res.modelUsed) {
        console.debug('[jaraqeh-ai]', {
          modelUsed: res.modelUsed,
          attempts: res.attempts,
          latencyMs: res.latencyMs,
          intent: res.intent,
        });
      }

      if (steps.length === 0) {
        setIsThinking(false);
        setMessages((prev) => [
          ...prev,
          {
            id: `agent-${Date.now()}`,
            role: 'agent',
            text: res.reply,
            modelUsed: res.modelUsed,
            attempts: res.attempts,
            latencyMs: res.latencyMs,
            notice: res.notice,
          },
        ]);
        soundService.playTick();
        return;
      }

      const thinkId = `think-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: thinkId,
          role: 'thinking',
          text: steps[0],
          thinkingSteps: steps,
          activeStepIndex: 0,
        },
      ]);

      const stepMs = res.modelUsed ? 280 : 420;
      steps.forEach((_, idx) => {
        if (idx === 0) return;
        const tid = window.setTimeout(() => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === thinkId ? { ...m, activeStepIndex: idx, text: steps[idx] } : m
            )
          );
        }, idx * stepMs);
        timersRef.current.push(tid);
      });

      const doneId = window.setTimeout(() => {
        const nextConfig = res.nextConfig ?? config ?? target.config;
        const nextHtml = res.generatedHtml ?? customHtml;
        const nextEngineId: EngineId = res.generatedHtml ? 'custom-html' : engineId;
        const nextCat: GameItem['category'] = res.generatedCategory ?? category;
        const resolvedBaseTitle =
          res.generatedTitle ||
          (title && title !== 'دستیار جرقه' ? title : target.title !== 'دستیار جرقه' ? target.title : 'پروژه جدید جرقه');
        const nextTitle = normalizeRemixTitle(
          resolvedBaseTitle,
          target.source === 'remix' && !res.generatedTitle
        );
        const nextCover =
          coverImage || generateAutoCover(nextTitle, nextCat, nextConfig, nextEngineId);

        if (res.attachPreviewCard) {
          setHasProject(true);
          setConfig(nextConfig);
          setCustomHtml(nextHtml);
          setEngineId(nextEngineId);
          setCategory(nextCat);
          setTitle(nextTitle);
          setCoverImage(nextCover);

          commitDraftAutoSave({
            nextConfig,
            nextTitle,
            nextCategory: nextCat,
            nextEngineId,
            nextHtml,
            nextCover,
            asked: true,
            promptUsed: rawPrompt,
          });
        }

        setMessages((prev) => [
          ...prev.filter((m) => m.id !== thinkId),
          {
            id: `agent-${Date.now()}`,
            role: 'agent',
            text: res.reply,
            modifiedFiles: res.modifiedFiles,
            modelUsed: res.modelUsed,
            attempts: res.attempts,
            latencyMs: res.latencyMs,
            notice: res.notice,
            previewCard: res.attachPreviewCard
              ? {
                  title: nextTitle,
                  coverImage: nextCover,
                  posterVariant: target.posterVariant,
                  config: nextConfig,
                  engineId: nextEngineId,
                  customHtml: nextHtml,
                }
              : undefined,
          },
        ]);
        setIsThinking(false);
        soundService.playBonus();
      }, steps.length * stepMs + 140);
      timersRef.current.push(doneId);
    },
    [target, config, customHtml, engineId, category, title, coverImage, commitDraftAutoSave]
  );

  const sendMessage = useCallback(
    async (
      rawText: string,
      options?: {
        forceBugFix?: boolean;
        errorText?: string;
        configOverride?: GameConfig;
        titleOverride?: string;
        engineIdOverride?: EngineId;
        customHtmlOverride?: string;
        firstBuildAskedOverride?: boolean;
        skipUserBubble?: boolean;
      }
    ) => {
      const activeConfig = options?.configOverride ?? config;
      if (!target || !activeConfig || isThinking) return;
      const forceBugFix = Boolean(options?.forceBugFix);
      const text = rawText.trim();
      if (!text && !forceBugFix) return;

      const userText = text || 'رفع خطا و اصلاح بازی';
      const activeTitle = options?.titleOverride ?? (title || target.title);
      const activeEngineId = options?.engineIdOverride ?? engineId;
      const activeCustomHtml = options?.customHtmlOverride ?? customHtml;
      const activeFirstBuildAsked = options?.firstBuildAskedOverride ?? firstBuildAsked;
      const liveThinkId = `live-think-${Date.now()}`;
      setInput('');
      setIsThinking(true);
      soundService.playTick();

      const collectedActivity: AgentActivityEvent[] = [];
      const pushActivity = (ev: AgentActivityEvent) => {
        // Mark previous active step as done when moving forward to a new stage
        for (let i = 0; i < collectedActivity.length; i++) {
          if (collectedActivity[i].status === 'active' && collectedActivity[i].stage !== ev.stage) {
            collectedActivity[i] = { ...collectedActivity[i], status: 'done' };
          }
        }
        const existingIdx = collectedActivity.findIndex(
          (item) => item.stage === ev.stage && item.status === 'active'
        );
        if (existingIdx >= 0 && ev.status === 'active') {
          collectedActivity[existingIdx] = ev;
        } else {
          collectedActivity.push(ev);
        }
        const snapshot = collectedActivity.slice(-7);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === liveThinkId ? { ...m, text: ev.label, activityLog: snapshot } : m
          )
        );
      };

      setMessages((prev) => [
        ...prev,
        ...(options?.skipUserBubble
          ? []
          : [{ id: `user-${Date.now()}`, role: 'user' as const, text: userText }]),
        {
          id: liveThinkId,
          role: 'thinking',
          text: 'ارسال درخواست به سرور واسط (jaraqeh-api)...',
          activityLog: [],
        },
      ]);

      const response = await agentChatService.respond({
        gameId: target.id,
        gameTitle: activeTitle,
        engineId: activeEngineId,
        currentConfig: activeConfig,
        currentHtml: activeCustomHtml,
        messageText: userText,
        errorText: options?.errorText ?? previewError ?? undefined,
        isFirstMessage: !activeFirstBuildAsked,
        isNewGameSource: target.source !== 'remix' && target.source !== 'draft',
        forceBugFix,
        mode: forceBugFix ? 'bugfix' : 'chat',
        history: buildCompactHistory(),
        onActivity: pushActivity,
      });

      // Remove the live waiting bubble once the Worker finishes
      setMessages((prev) => prev.filter((m) => m.id !== liveThinkId));

      if (response.ok === false || response.intent === 'error') {
        setIsThinking(false);
        const failedSnapshot = collectedActivity.slice(-7);
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'error',
            text:
              response.errorMessage ||
              response.reply ||
              'ارتباط با سرور هوش مصنوعی برقرار نشد. لطفاً دوباره تلاش کن.',
            activityLog: failedSnapshot.length > 0 ? failedSnapshot : undefined,
            retryText: userText,
            retryOptions: options,
          },
        ]);
        return;
      }

      if (
        response.shouldAskPreBuildQuestions &&
        response.customQuestions &&
        !forceBugFix
      ) {
        setQaLang(response.language);
        setQaQuestions(response.customQuestions);
        setPendingBuildResponse(response);
        setPendingPromptText(userText);
        setQaOpen(true);
        setIsThinking(false);
        return;
      }

      if (response.intent === 'build' || response.intent === 'bugfix') {
        setFirstBuildAsked(true);
      }

      streamAgentResponse(response, userText);
    },
    [
      target,
      config,
      isThinking,
      title,
      engineId,
      customHtml,
      previewError,
      firstBuildAsked,
      buildCompactHistory,
      streamAgentResponse,
    ]
  );

  // Hydrate chat whenever a new target opens
  useEffect(() => {
    if (!open || !target) return;
    clearTimers();
    const clonedConfig: GameConfig = {
      ...target.config,
      palette: { ...target.config.palette },
    };
    const isChatOnly = target.source === 'chat';
    const cleanTitle = isChatOnly
      ? 'دستیار جرقه'
      : normalizeRemixTitle(target.title, target.source === 'remix');
    setHasProject(!isChatOnly);
    setTitle(cleanTitle);
    setCategory(target.category);
    setEngineId(target.customHtml ? 'custom-html' : target.engineId);
    setCustomHtml(target.customHtml);
    setConfig(clonedConfig);
    setCoverImage(isChatOnly ? undefined : target.coverImage);
    setDraftId(target.source === 'draft' ? target.id : undefined);
    setFirstBuildAsked(Boolean(target.firstPromptAsked));
    setInput('');
    setIsThinking(false);
    setPreviewOpen(false);
    setPreviewError(null);
    setQaOpen(false);
    setPendingBuildResponse(null);

    const tag = !isChatOnly ? formatGameHandleTag(cleanTitle) : '';
    const shouldShowIntro = !(isChatOnly && target.initialPrompt && target.initialPrompt.trim());
    if (shouldShowIntro) {
      const introMsg: ChatMessage = {
        id: `intro-${target.id}`,
        role: 'agent',
        text: isChatOnly
          ? 'سلام! چه بازی، میم یا مینی‌اپی می‌خوای امروز برات بسازم؟'
          : target.source === 'remix'
            ? `روی ${tag} آماده‌ام! هر تغییری می‌خوای — از سرعت و قوانین تا ساخت یک نسخه کاملاً جدید یا میم تعاملی — برام بنویس.`
            : target.source === 'draft'
              ? `پیش‌نویس ${tag} باز شد. می‌تونی تغییرات جدید بدی یا مستقیم کارت پیش‌نمایش پایین رو باز کنی.`
              : `آماده ساختم! ایده بازی، پازل، میم تعاملی یا مینی‌اپ مورد نظرت رو بنویس تا برات بسازمش.`,
        previewCard:
          target.source === 'draft' || target.source === 'template'
            ? {
                title: cleanTitle,
                coverImage: target.coverImage,
                posterVariant: target.posterVariant,
                config: clonedConfig,
                engineId: target.customHtml ? 'custom-html' : target.engineId,
                customHtml: target.customHtml,
              }
            : undefined,
      };
      setMessages([introMsg]);
    } else {
      setMessages([]);
    }

    if (!isChatOnly && !target.customHtml) {
      const diag = validateAndDiagnoseGame(clonedConfig, target.engineId);
      if (diag.severity === 'error') {
        appendBugMessage(diag.issues[0] ?? 'تنظیمات بازی نامعتبر است');
      }
    }

    if (initialAutoSentRef.current !== target.id) {
      initialAutoSentRef.current = null;
    }
  }, [open, target?.id, target?.source]);

  // Fire initialPrompt strictly ONCE per target using fresh hydrated values (fixes blank first-message bug)
  useEffect(() => {
    if (!open || !target || !target.initialPrompt || !target.initialPrompt.trim()) return;
    if (!config) return;
    if (initialAutoSentRef.current === target.id) return;
    initialAutoSentRef.current = target.id;
    const initText = target.initialPrompt.trim();
    const isChatOnly = target.source === 'chat';
    const cleanTitle = isChatOnly
      ? 'دستیار جرقه'
      : normalizeRemixTitle(target.title, target.source === 'remix');
    void sendMessage(initText, {
      configOverride: {
        ...target.config,
        palette: { ...target.config.palette },
      },
      titleOverride: cleanTitle,
      engineIdOverride: target.customHtml ? 'custom-html' : target.engineId,
      customHtmlOverride: target.customHtml,
      firstBuildAskedOverride: Boolean(target.firstPromptAsked),
    });
  }, [open, target?.id, target?.initialPrompt, config, sendMessage]);

  // Mount native Canvas engine inside bottom-to-top Preview Sheet (for non-HTML games only)
  useEffect(() => {
    if (!previewOpen || !target || !config || engineId === 'custom-html' || customHtml) return;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    let ro: ResizeObserver | null = null;
    try {
      const engine = createMiniGameEngine(
        engineId,
        canvas,
        config,
        0,
        () => {},
        `chat-preview-${target.id}`
      );
      engineRef.current = engine;
      const rect = stage.getBoundingClientRect();
      engine.resize(rect.width || 360, rect.height || 460);
      engine.start();
      setPreviewError(null);

      ro = new ResizeObserver((entries) => {
        try {
          for (const e of entries) {
            if (e.contentRect.width > 40 && e.contentRect.height > 40) {
              engine.resize(e.contentRect.width, e.contentRect.height);
            }
          }
        } catch (err) {
          appendBugMessage(err instanceof Error ? err.message : 'خطای تغییر اندازه پیش‌نمایش');
        }
      });
      ro.observe(stage);
    } catch (err) {
      appendBugMessage(err instanceof Error ? err.message : 'خطا در راه‌اندازی پیش‌نمایش');
    }

    return () => {
      ro?.disconnect();
      try {
        engineRef.current?.destroy();
      } catch {
        // ignore cleanup error
      }
      engineRef.current = null;
    };
  }, [previewOpen, previewSeed, target?.id, engineId, customHtml]);

  const handleCompleteQa = async (answers: [PreBuildOption | null, PreBuildOption | null]) => {
    if (!target || !config || !qaQuestions) return;
    setQaOpen(false);
    setFirstBuildAsked(true);
    setIsThinking(true);

    const qaSummary = qaQuestions.map((q, idx) => ({
      question: q.title,
      answer: answers[idx]?.label ?? (qaLang === 'fa' ? 'رد شده (پیش‌فرض)' : 'Skipped (default)'),
    }));

    const liveThinkId = `live-qa-${Date.now()}`;
    const qaActivity: AgentActivityEvent[] = [];
    const pushQaActivity = (ev: AgentActivityEvent) => {
      for (let i = 0; i < qaActivity.length; i++) {
        if (qaActivity[i].status === 'active' && qaActivity[i].stage !== ev.stage) {
          qaActivity[i] = { ...qaActivity[i], status: 'done' };
        }
      }
      const idx = qaActivity.findIndex((item) => item.stage === ev.stage && item.status === 'active');
      if (idx >= 0 && ev.status === 'active') qaActivity[idx] = ev;
      else qaActivity.push(ev);
      const snap = qaActivity.slice(-7);
      setMessages((prev) =>
        prev.map((m) => (m.id === liveThinkId ? { ...m, text: ev.label, activityLog: snap } : m))
      );
    };

    setMessages((prev) => [
      ...prev,
      {
        id: liveThinkId,
        role: 'thinking',
        text: 'ارسال پاسخ‌های شما به سرور واسط (jaraqeh-api)...',
        activityLog: [],
      },
    ]);

    // Real Worker qa_followup to generate tailored full HTML5 app
    const workerRes = await agentChatService.respond({
      gameId: target.id,
      gameTitle: title || target.title,
      engineId,
      currentConfig: config,
      currentHtml: customHtml,
      messageText: pendingPromptText || title || target.title,
      isFirstMessage: false,
      isNewGameSource: false,
      mode: 'qa_followup',
      qaAnswers: qaSummary,
      history: buildCompactHistory(),
      onActivity: pushQaActivity,
    });

    setMessages((prev) => prev.filter((m) => m.id !== liveThinkId));

    if (workerRes.ok === false || workerRes.intent === 'error') {
      setIsThinking(false);
      setPendingBuildResponse(null);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'error',
          text:
            workerRes.errorMessage ||
            workerRes.reply ||
            'ارتباط با سرور هوش مصنوعی برقرار نشد. لطفاً دوباره تلاش کن.',
          activityLog: qaActivity.length > 0 ? qaActivity.slice(-7) : undefined,
          retryText: pendingPromptText || title || target.title,
        },
      ]);
      return;
    }

    const mergedLocal = applyPreBuildAnswers(pendingBuildResponse?.nextConfig ?? config, answers);
    setPendingBuildResponse(null);

    if (workerRes.generatedHtml) {
      streamAgentResponse(workerRes, pendingPromptText);
      return;
    }

    const enriched: AgentChatResponse = {
      ...workerRes,
      nextConfig: mergedLocal.config,
      changesSummary: [...workerRes.changesSummary, ...mergedLocal.summaries],
      attachPreviewCard: false,
      shouldAskPreBuildQuestions: false,
    };
    streamAgentResponse(enriched, pendingPromptText);
  };

  const handleTriggerBugFix = (bugMsgId: string, errText?: string) => {
    setPreviewOpen(false);
    setMessages((prev) => prev.map((m) => (m.id === bugMsgId ? { ...m, fixed: true } : m)));
    void sendMessage('رفع خطای شناسایی‌شده و بازگرداندن نسخه سالم بازی', {
      forceBugFix: true,
      errorText: errText ?? previewError ?? undefined,
    });
  };

  const handleOpenPublishFlow = () => {
    if (!target || !config) return;
    const savedId = commitDraftAutoSave({
      nextConfig: config,
      nextTitle: normalizeRemixTitle(title || target.title, target.source === 'remix'),
      nextCategory: category,
      nextEngineId: customHtml ? 'custom-html' : engineId,
      nextHtml: customHtml,
      nextCover: coverImage,
      asked: firstBuildAsked,
    });
    setPreviewOpen(false);
    soundService.playTick();
    onOpenPublish({
      draftId: savedId ?? draftId,
      title: normalizeRemixTitle(title || target.title, target.source === 'remix'),
      caption: target.caption || `ساخته‌شده توسط @${userHandle}`,
      hint: target.hint,
      engineId: customHtml ? 'custom-html' : engineId,
      posterVariant: target.posterVariant,
      coverImage,
      category,
      config,
      customHtml,
      isRemix: target.source === 'remix',
    });
  };

  const transitionClass = springEnabled ? '' : 'sheet-instant';
  const isSandboxPreview = Boolean(customHtml) || engineId === 'custom-html';

  return (
    <div
      role="dialog"
      aria-label="چت ادیتور ایجنتی"
      aria-hidden={!open}
      data-editor-open={open && Boolean(target) && Boolean(config) ? 'true' : 'false'}
      className={`editor-panel ${transitionClass} flex h-full flex-col bg-[#07070A]`}
    >
      {open && target && config && (
        <>
          {/* Minimal Clean Header */}
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0B0B10] px-3.5 pb-2.5 pt-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setPreviewOpen(false);
                  onClose();
                }}
                aria-label="بستن چت"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-white cursor-pointer active:scale-90 transition-transform will-change-transform"
              >
                <CloseIcon size={17} />
              </button>
              {hasProject && (
                <div className="h-9 w-7 shrink-0 overflow-hidden rounded-lg border border-white/12">
                  <GamePosterArtwork variant={target.posterVariant} coverImage={coverImage} />
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-[14px] font-extrabold text-white">
                  {hasProject
                    ? normalizeRemixTitle(title || target.title, target.source === 'remix')
                    : 'دستیار جرقه'}
                </div>
                <div
                  dir={hasProject ? 'ltr' : 'rtl'}
                  className="truncate text-[10.5px] font-semibold text-white/45"
                >
                  {hasProject ? `@${userHandle}` : 'استودیوی ساخت بازی و مینی‌اپ'}
                </div>
              </div>
            </div>

            {hasProject && (
              <button
                type="button"
                onClick={handleOpenPublishFlow}
                className="liquid-glass-bright shrink-0 rounded-full px-3.5 py-1.5 text-[11.5px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform will-change-transform"
              >
                انتشار در فید
              </button>
            )}
          </header>

          {/* Agentic Chat Message Stream */}
          <div
            ref={chatScrollRef}
            className="no-scrollbar flex-1 overflow-y-auto px-3.5 pb-32 pt-3.5"
          >
            <div className="flex flex-col gap-3">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="micro-pop flex justify-start">
                      <div
                        dir="auto"
                        className="max-w-[84%] rounded-[20px] rounded-tr-[6px] bg-white px-3.5 py-2.5 text-[13px] font-semibold leading-relaxed text-[#09090B]"
                      >
                        {msg.text}
                      </div>
                    </div>
                  );
                }

                if (msg.role === 'thinking') {
                  return (
                    <div key={msg.id} className="micro-pop flex justify-end">
                      <div className="build-card-shell w-full max-w-[92%]">
                        <div className="build-card-spinner" aria-hidden="true" />
                        <div className="build-card-inner px-3.5 py-2.5">
                          {msg.activityLog && msg.activityLog.length > 0 ? (
                            <div className="flex flex-col gap-1.5">
                              {msg.activityLog.map((ev) => (
                                <div key={ev.id} className="flex items-start gap-2">
                                  <span
                                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                      ev.status === 'done'
                                        ? 'bg-[#30D158]'
                                        : ev.status === 'warn'
                                          ? 'bg-[#FF9F0A]'
                                          : ev.status === 'error'
                                            ? 'bg-[#FF453A]'
                                            : 'bg-[#4285F4] animate-pulse'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div
                                      className={`text-[11.5px] font-semibold leading-snug ${
                                        ev.status === 'active'
                                          ? 'text-[#93C5FD]'
                                          : ev.status === 'warn'
                                            ? 'text-[#FFD68A]'
                                            : ev.status === 'error'
                                              ? 'text-[#FF859D]'
                                              : 'text-white/72'
                                      }`}
                                    >
                                      {ev.label}
                                    </div>
                                    {ev.detail && (
                                      <div
                                        dir="auto"
                                        className="mt-0.5 truncate font-mono text-[10px] text-white/45"
                                      >
                                        {ev.detail}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 text-[12px] font-bold text-[#93C5FD]">
                              <span className="h-2 w-2 rounded-full bg-[#4285F4] animate-pulse" />
                              <span>{msg.text}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                if (msg.role === 'bug') {
                  return (
                    <div key={msg.id} className="micro-pop flex justify-end">
                      <div className="w-full max-w-[90%] rounded-[20px] border border-[#FF375F]/35 bg-[#1B0D12] p-3.5">
                        <div className="text-[13px] font-extrabold text-[#FF859D]">
                          {msg.text}
                        </div>
                        {msg.bugError && (
                          <div dir="ltr" className="mt-1 truncate font-mono text-[10.5px] text-white/65">
                            {msg.bugError}
                          </div>
                        )}
                        {!msg.fixed ? (
                          <button
                            type="button"
                            onClick={() => handleTriggerBugFix(msg.id, msg.bugError)}
                            className="mt-3 h-9 rounded-full bg-white px-4 text-[12px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform will-change-transform"
                          >
                            رفع خطا
                          </button>
                        ) : (
                          <div className="mt-2.5 text-[11px] font-bold text-[#30D158]">
                            برای بررسی و رفع ارسال شد
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                if (msg.role === 'error') {
                  return (
                    <div key={msg.id} className="micro-pop flex justify-end">
                      <div className="w-full max-w-[92%] rounded-[20px] border border-[#FF9F0A]/35 bg-[#1B1308] p-3.5">
                        {msg.activityLog && msg.activityLog.length > 0 && (
                          <div className="mb-2.5 flex flex-col gap-1 border-b border-white/[0.08] pb-2">
                            {msg.activityLog.map((ev) => (
                              <div key={ev.id} className="flex items-start gap-2 text-[10.5px]">
                                <span
                                  className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                                    ev.status === 'done'
                                      ? 'bg-[#30D158]'
                                      : ev.status === 'warn'
                                        ? 'bg-[#FF9F0A]'
                                        : 'bg-[#FF453A]'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span
                                  className={
                                    ev.status === 'error'
                                      ? 'font-semibold text-[#FF859D]'
                                      : 'text-white/55'
                                  }
                                >
                                  {ev.label}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="text-[12.5px] font-semibold leading-relaxed text-[#FFD68A]">
                          {msg.text}
                        </div>
                        {msg.retryText && (
                          <button
                            type="button"
                            disabled={isThinking}
                            onClick={() => {
                              const rt = msg.retryText!;
                              const opts = msg.retryOptions;
                              setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                              void sendMessage(rt, { ...opts, skipUserBubble: true });
                            }}
                            className="mt-3 h-9 rounded-full bg-white px-4 text-[12px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform disabled:opacity-50 will-change-transform"
                          >
                            تلاش مجدد
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="micro-pop flex justify-end">
                    <div className="flex w-full max-w-[90%] flex-col gap-2">
                      <div
                        dir="auto"
                        className="glass-static whitespace-pre-line rounded-[20px] rounded-tl-[6px] px-3.5 py-2.5 text-[13px] leading-relaxed text-white/92"
                      >
                        {msg.text}
                      </div>

                      {msg.notice && (
                        <div className="px-1 text-[10.5px] text-[#F59E0B]/85">{msg.notice}</div>
                      )}

                      {msg.modifiedFiles && msg.modifiedFiles.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 px-0.5">
                          {msg.modifiedFiles.map((file) => (
                            <span
                              key={file}
                              dir="ltr"
                              className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1 font-mono text-[10px] text-[#93C5FD]"
                            >
                              {file}
                            </span>
                          ))}
                        </div>
                      )}

                      {msg.previewCard && (
                        <button
                          type="button"
                          onClick={() => {
                            soundService.playTick();
                            setPreviewError(null);
                            setPreviewSeed((s) => s + 1);
                            setPreviewOpen(true);
                          }}
                          className="glass-static flex items-center gap-3 rounded-[20px] border border-white/15 p-2.5 text-right cursor-pointer active:scale-[0.98] transition-transform will-change-transform"
                        >
                          <div className="h-[58px] w-[44px] shrink-0 overflow-hidden rounded-xl border border-white/10">
                            <GamePosterArtwork
                              variant={msg.previewCard.posterVariant}
                              coverImage={msg.previewCard.coverImage}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-extrabold text-white">
                              {msg.previewCard.title}
                            </div>
                            <div className="mt-0.5 text-[11px] font-semibold text-[#30D158]">
                              {msg.previewCard.engineId === 'custom-html'
                                ? 'پیش‌نمایش تعاملی ایزوله آماده است'
                                : 'فایل پیش‌نمایش آماده است'}
                            </div>
                          </div>
                          <span className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-[11.5px] font-extrabold text-[#09090B]">
                            <PlayIcon size={12} />
                            <span>پیش‌نمایش</span>
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Single Clean Bottom Composer */}
          <div
            className="shrink-0 border-t border-white/[0.08] bg-[#0B0B10] px-3.5 pb-[calc(env(safe-area-inset-bottom)+14px)] pt-2.5"
            style={{
              transform:
                keyboardInset > 0
                  ? `translate3d(0, -${keyboardInset}px, 0)`
                  : 'translate3d(0, 0, 0)',
              transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <div className="flex items-end gap-2">
              <div className="flex min-h-[48px] flex-1 items-center rounded-[24px] border border-white/12 bg-white/[0.05] px-4 py-2">
                <textarea
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void sendMessage(input);
                    }
                  }}
                  placeholder={
                    gameHandleTag
                      ? `به ${gameHandleTag} چی اضافه کنم یا چه تغییری بدم؟`
                      : 'پیام یا ایده بازی، میم یا مینی‌اپ رو بنویس...'
                  }
                  className="prompt-input-clean max-h-24 w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-white placeholder:text-white/40"
                />
              </div>

              <button
                type="button"
                disabled={isThinking || !input.trim()}
                onClick={() => void sendMessage(input)}
                aria-label="ارسال دستور"
                className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full bg-white text-[#09090B] cursor-pointer active:scale-90 transition-transform disabled:opacity-40 will-change-transform"
              >
                <ArrowUpIcon size={20} />
              </button>
            </div>
          </div>

          {/* Bottom-to-Top GPU-Only Live Preview Sheet (Hybrid Engine!) */}
          <div
            role="dialog"
            aria-label="پیش‌نمایش زنده بازی"
            aria-hidden={!previewOpen}
            data-sheet-open={previewOpen ? 'true' : 'false'}
            className={`sheet-panel ${transitionClass} inset-0 flex h-full flex-col bg-black`}
            style={{ zIndex: 76 }}
          >
            {previewOpen && (
              <>
                <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#0B0B10] px-3.5 py-3">
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(false)}
                    aria-label="بستن پیش‌نمایش"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer active:scale-90 transition-transform"
                  >
                    <CloseIcon size={17} />
                  </button>
                  <div className="truncate px-2 text-[14px] font-extrabold text-white">
                    {normalizeRemixTitle(title || target.title, target.source === 'remix')}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewError(null);
                      setPreviewSeed((s) => s + 1);
                    }}
                    aria-label="شروع مجدد"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer active:scale-90 transition-transform"
                  >
                    <RestartIcon size={16} />
                  </button>
                </div>

                <div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden bg-[#121216]">
                  <ErrorBoundary
                    fallbackTitle="بازی یه باگی داره"
                    actionLabel="رفع خطا در چت"
                    onErrorDetected={(msg) => appendBugMessage(msg)}
                    onRetry={() => {
                      setPreviewOpen(false);
                      void sendMessage('رفع خطای شناسایی‌شده و بازیابی بازی', {
                        forceBugFix: true,
                        errorText: previewError ?? undefined,
                      });
                    }}
                  >
                    {isSandboxPreview && customHtml ? (
                      <HybridSandboxFrame
                        title={title || target.title}
                        html={customHtml}
                        paused={!previewOpen}
                        reloadKey={previewSeed}
                        onRuntimeError={(msg) => appendBugMessage(msg)}
                      />
                    ) : (
                      <canvas
                        ref={canvasRef}
                        onPointerDown={(e) => {
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                            const r = e.currentTarget.getBoundingClientRect();
                            engineRef.current?.triggerPrimaryDown(e.clientX - r.left, e.clientY - r.top);
                          } catch (err) {
                            appendBugMessage(err instanceof Error ? err.message : 'خطا در لمس بازی');
                          }
                        }}
                        onPointerMove={(e) => {
                          try {
                            if (!engineRef.current?.triggerPrimaryMove) return;
                            const r = e.currentTarget.getBoundingClientRect();
                            engineRef.current.triggerPrimaryMove(e.clientX - r.left, e.clientY - r.top);
                          } catch {
                            // ignore transient move errors
                          }
                        }}
                        onPointerUp={() => engineRef.current?.triggerPrimaryUp()}
                        onPointerCancel={() => engineRef.current?.triggerPrimaryUp()}
                        className="block h-full w-full touch-none cursor-pointer"
                      />
                    )}
                  </ErrorBoundary>

                  {previewError && (
                    <div className="micro-pop absolute inset-x-3 bottom-4 z-20 flex items-center justify-between gap-2.5 rounded-[18px] border border-[#FF375F]/40 bg-[#1B0D12]/95 px-3.5 py-2.5">
                      <span className="truncate text-[11.5px] font-bold text-[#FF859D]">
                        بازی یه باگی داره، می‌خوای رفعش کنم؟
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const err = previewError;
                          setPreviewOpen(false);
                          void sendMessage('رفع خطای شناسایی‌شده و بازیابی بازی', {
                            forceBugFix: true,
                            errorText: err,
                          });
                        }}
                        className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
                      >
                        رفع خطا
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 gap-2 border-t border-white/[0.08] bg-[#0B0B10] px-4 pb-[calc(env(safe-area-inset-bottom)+14px)] pt-3">
                  <button
                    type="button"
                    onClick={handleOpenPublishFlow}
                    className="h-[46px] flex-1 rounded-full bg-white/[0.09] text-[12.5px] font-bold text-white cursor-pointer active:scale-95 transition-transform"
                  >
                    تنظیم کاور و نام
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenPublishFlow}
                    className="liquid-glass-bright h-[46px] flex-[1.4] rounded-full text-[13px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
                  >
                    انتشار در فید
                  </button>
                </div>
              </>
            )}
          </div>

          <PreBuildQuestionFlow
            open={qaOpen}
            language={qaLang}
            questions={qaQuestions}
            onCancel={() => {
              setQaOpen(false);
              setPendingBuildResponse(null);
              onToast('در صورت نیاز دوباره برام بنویس');
            }}
            onComplete={(ans) => void handleCompleteQa(ans)}
          />
        </>
      )}
    </div>
  );
});
