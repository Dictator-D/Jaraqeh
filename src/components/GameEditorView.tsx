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
  type AgentChatResponse,
} from '../services/agentChatService';
import {
  applyPreBuildAnswers,
  preBuildQuestionService,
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

export interface EditorTarget {
  source: 'remix' | 'draft' | 'template';
  id: string;
  title: string;
  caption: string;
  hint: string;
  engineId: EngineId;
  posterVariant: string;
  coverImage?: string;
  category: GameItem['category'];
  config: GameConfig;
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
  buildPrompt?: string;
  firstPromptAsked: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'agent' | 'thinking' | 'bug';
  text: string;
  thinkingSteps?: string[];
  activeStepIndex?: number;
  modifiedFiles?: string[];
  previewCard?: {
    title: string;
    coverImage?: string;
    posterVariant: string;
    config: GameConfig;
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
    isRemix?: boolean;
  }) => void;
  onToast: (message: string) => void;
}

/**
 * Full-Screen Agentic Chat Game Editor (V4.4)
 * - ZERO static sliders/settings tab
 * - ZERO cramped top preview box
 * - ZERO duplicate send buttons or permanent header fix button
 * - Bilingual intent detection (casual chat vs build/bugfix)
 * - 50+ dynamic agent thinking steps, modified files list, attached Preview File Card
 * - Bottom-to-top GPU-only live Preview Sheet with Publish & Cover actions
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
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [coverImage, setCoverImage] = useState<string | undefined>(undefined);
  const [firstBuildAsked, setFirstBuildAsked] = useState(false);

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
  const keyboardInset = useVisualViewportInset(open);

  const gameHandleTag = useMemo(
    () => (target ? formatGameHandleTag(target.title) : '@بازی'),
    [target]
  );

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => () => clearTimers(), []);

  // Auto-scroll chat to latest message softly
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
    (nextConfig: GameConfig, nextTitle: string, nextCover: string | undefined, asked: boolean, promptUsed?: string) => {
      if (!target) return undefined;
      const savedId = onAutoSaveDraft({
        existingDraftId: draftId,
        sourceGameId: target.sourceGameId ?? (target.source === 'remix' ? target.id : undefined),
        isRemix: target.source === 'remix',
        title: nextTitle,
        caption: target.caption || `ساخته‌شده توسط @${userHandle}`,
        hint: target.hint,
        engineId: target.engineId,
        posterVariant: target.posterVariant,
        coverImage: nextCover,
        category: target.category,
        config: nextConfig,
        buildPrompt: promptUsed,
        firstPromptAsked: asked,
      });
      setDraftId(savedId);
      return savedId;
    },
    [target, draftId, onAutoSaveDraft, userHandle]
  );

  // Run animated thinking progression inside chat then append final agent message
  const streamAgentResponse = useCallback(
    (res: AgentChatResponse, rawPrompt: string, baseTitle: string, baseCover?: string) => {
      if (!target) return;
      const steps = res.thinkingSteps;

      if (steps.length === 0) {
        // Immediate natural conversation reply (no thinking spinner / no build card!)
        setIsThinking(false);
        setMessages((prev) => [
          ...prev,
          {
            id: `agent-${Date.now()}`,
            role: 'agent',
            text: res.reply,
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

      const stepMs = 460;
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
        const finalConfig = res.nextConfig ?? config ?? target.config;
        const finalTitle = normalizeRemixTitle(baseTitle || target.title, target.source === 'remix');
        const finalCover =
          baseCover ||
          generateAutoCover(finalTitle, target.category, finalConfig, target.engineId);

        setConfig(finalConfig);
        setTitle(finalTitle);
        setCoverImage(finalCover);
        commitDraftAutoSave(finalConfig, finalTitle, finalCover, true, rawPrompt);

        setMessages((prev) => [
          ...prev.filter((m) => m.id !== thinkId),
          {
            id: `agent-${Date.now()}`,
            role: 'agent',
            text: res.reply,
            modifiedFiles: res.modifiedFiles,
            previewCard: res.attachPreviewCard
              ? {
                  title: finalTitle,
                  coverImage: finalCover,
                  posterVariant: target.posterVariant,
                  config: finalConfig,
                }
              : undefined,
          },
        ]);
        setIsThinking(false);
        soundService.playBonus();
      }, steps.length * stepMs + 160);
      timersRef.current.push(doneId);
    },
    [target, config, commitDraftAutoSave]
  );

  const sendMessage = useCallback(
    async (rawText: string, forceBugFix = false) => {
      if (!target || !config || isThinking) return;
      const text = rawText.trim();
      if (!text && !forceBugFix) return;

      const userText = text || 'رفع خطا و اصلاح بازی';
      setInput('');
      setIsThinking(true);
      soundService.playTick();

      setMessages((prev) => [
        ...prev,
        { id: `user-${Date.now()}`, role: 'user', text: userText },
      ]);

      const response = await agentChatService.respond({
        gameId: target.id,
        gameTitle: title || target.title,
        engineId: target.engineId,
        currentConfig: config,
        messageText: userText,
        isFirstMessage: !firstBuildAsked,
        isNewGameSource: target.source !== 'remix' && target.source !== 'draft',
        forceBugFix,
      });

      if (response.shouldAskPreBuildQuestions && !forceBugFix) {
        const qa = await preBuildQuestionService.generateQuestions({
          promptText: userText,
          source: target.source === 'remix' ? 'remix' : 'studio',
          engineId: target.engineId,
          gameTitle: title || target.title,
        });
        setQaLang(qa.language);
        setQaQuestions(qa.questions);
        setPendingBuildResponse(response);
        setPendingPromptText(userText);
        setQaOpen(true);
        setIsThinking(false);
        return;
      }

      if (response.intent === 'build' || response.intent === 'bugfix') {
        setFirstBuildAsked(true);
      }

      streamAgentResponse(response, userText, title || target.title, coverImage);
    },
    [target, config, isThinking, title, firstBuildAsked, coverImage, streamAgentResponse]
  );

  // Hydrate chat whenever a new target opens
  useEffect(() => {
    if (!open || !target) return;
    clearTimers();
    const clonedConfig: GameConfig = {
      ...target.config,
      palette: { ...target.config.palette },
    };
    const cleanTitle = normalizeRemixTitle(target.title, target.source === 'remix');
    setTitle(cleanTitle);
    setConfig(clonedConfig);
    setCoverImage(target.coverImage);
    setDraftId(target.source === 'draft' ? target.id : undefined);
    setFirstBuildAsked(Boolean(target.firstPromptAsked));
    setInput('');
    setIsThinking(false);
    setPreviewOpen(false);
    setPreviewError(null);
    setQaOpen(false);
    setPendingBuildResponse(null);

    const tag = formatGameHandleTag(cleanTitle);
    const introMsg: ChatMessage = {
      id: `intro-${target.id}`,
      role: 'agent',
      text:
        target.source === 'remix'
          ? `روی ${tag} آماده‌ام! هر تغییری توی سرعت، فیزیک، پالت رنگی، صدا یا قوانین می‌خوای بهم بگو تا بسازمش.`
          : target.source === 'draft'
            ? `پیش‌نویس ${tag} باز شد. می‌تونی تغییرات جدید بدی یا مستقیم کارت پیش‌نمایش پایین رو باز کنی.`
            : `تمپلیت ${tag} آماده‌ست. برام بنویس دوست داری چطوری تغییرش بدم تا واست بسازم.`,
      previewCard:
        target.source === 'draft' || target.source === 'template'
          ? {
              title: cleanTitle,
              coverImage: target.coverImage,
              posterVariant: target.posterVariant,
              config: clonedConfig,
            }
          : undefined,
    };
    setMessages([introMsg]);

    // Check automatically for any invalid baseline config bug and offer 1-tap chat fix
    const diag = validateAndDiagnoseGame(clonedConfig, target.engineId);
    if (diag.severity === 'error') {
      appendBugMessage(diag.issues[0] ?? 'تنظیمات بازی نامعتبر است');
    }

    // If launched directly from Studio prompt tab with an initial prompt, trigger it automatically
    if (target.initialPrompt && target.initialPrompt.trim()) {
      const initText = target.initialPrompt.trim();
      const tid = window.setTimeout(() => {
        void sendMessage(initText);
      }, 220);
      timersRef.current.push(tid);
    }
  }, [open, target?.id, target?.source]);

  // Mount live game inside bottom-to-top Preview Sheet ONLY when previewOpen is true
  useEffect(() => {
    if (!previewOpen || !target || !config || target.engineId === 'custom-html') return;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    let ro: ResizeObserver | null = null;
    try {
      const engine = createMiniGameEngine(
        target.engineId,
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
  }, [previewOpen, previewSeed, target?.id, target?.engineId]);

  const handleCompleteQa = (answers: [PreBuildOption | null, PreBuildOption | null]) => {
    if (!target || !config || !pendingBuildResponse) return;
    const base = pendingBuildResponse.nextConfig ?? config;
    const merged = applyPreBuildAnswers(base, answers);
    setQaOpen(false);
    setFirstBuildAsked(true);
    setIsThinking(true);

    const enriched: AgentChatResponse = {
      ...pendingBuildResponse,
      nextConfig: merged.config,
      changesSummary: [...pendingBuildResponse.changesSummary, ...merged.summaries],
      attachPreviewCard: true,
      shouldAskPreBuildQuestions: false,
      reply:
        pendingBuildResponse.language === 'fa'
          ? `بر اساس انتخاب‌های تو نسخه جدید آماده شد و در پیش‌نویس ذخیره گردید. کارت پیش‌نمایش پایین رو باز کن!`
          : `Your custom build is ready and saved to your draft. Tap the preview card below to try it!`,
    };
    setPendingBuildResponse(null);
    streamAgentResponse(enriched, pendingPromptText, title || target.title, coverImage);
  };

  const handleTriggerBugFix = (bugMsgId: string) => {
    setPreviewOpen(false);
    setMessages((prev) => prev.map((m) => (m.id === bugMsgId ? { ...m, fixed: true } : m)));
    void sendMessage('رفع خطای شناسایی‌شده و بازیابی ثبات بازی', true);
  };

  const handleOpenPublishFlow = () => {
    if (!target || !config) return;
    const savedId = commitDraftAutoSave(config, title || target.title, coverImage, firstBuildAsked);
    setPreviewOpen(false);
    soundService.playTick();
    onOpenPublish({
      draftId: savedId ?? draftId,
      title: normalizeRemixTitle(title || target.title, target.source === 'remix'),
      caption: target.caption || `ساخته‌شده توسط @${userHandle}`,
      hint: target.hint,
      engineId: target.engineId,
      posterVariant: target.posterVariant,
      coverImage,
      category: target.category,
      config,
      isRemix: target.source === 'remix',
    });
  };

  const transitionClass = springEnabled ? '' : 'sheet-instant';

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
          {/* Minimal Clean Header (NO permanent Fix button) */}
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
              <div className="h-9 w-7 shrink-0 overflow-hidden rounded-lg border border-white/12">
                <GamePosterArtwork variant={target.posterVariant} coverImage={coverImage} />
              </div>
              <div className="min-w-0">
                <div className="truncate text-[14px] font-extrabold text-white">
                  {normalizeRemixTitle(title || target.title, target.source === 'remix')}
                </div>
                <div dir="ltr" className="truncate text-[10.5px] font-semibold text-white/45">
                  @{userHandle}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenPublishFlow}
              className="liquid-glass-bright shrink-0 rounded-full px-3.5 py-1.5 text-[11.5px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform will-change-transform"
            >
              انتشار در فید
            </button>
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
                      <div className="build-card-shell max-w-[88%]">
                        <div className="build-card-spinner" aria-hidden="true" />
                        <div className="build-card-inner px-3.5 py-2.5">
                          <div className="flex items-center gap-2 text-[12px] font-bold text-[#93C5FD]">
                            <span className="h-2 w-2 rounded-full bg-[#4285F4] animate-pulse" />
                            <span>{msg.text}</span>
                          </div>
                          {msg.thinkingSteps && msg.thinkingSteps.length > 1 && (
                            <div className="mt-2 flex gap-1" aria-hidden="true">
                              {msg.thinkingSteps.map((_, idx) => (
                                <span
                                  key={idx}
                                  className="h-1 flex-1 rounded-full"
                                  style={{
                                    backgroundColor:
                                      idx <= (msg.activeStepIndex ?? 0)
                                        ? '#60A5FA'
                                        : 'rgba(255,255,255,0.14)',
                                  }}
                                />
                              ))}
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
                          <div className="mt-1 text-[11px] text-white/65">{msg.bugError}</div>
                        )}
                        {!msg.fixed ? (
                          <button
                            type="button"
                            onClick={() => handleTriggerBugFix(msg.id)}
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

                // Normal / Build Agent Message
                return (
                  <div key={msg.id} className="micro-pop flex justify-end">
                    <div className="w-full max-w-[90%] flex flex-col gap-2">
                      <div
                        dir="auto"
                        className="glass-static whitespace-pre-line rounded-[20px] rounded-tl-[6px] px-3.5 py-2.5 text-[13px] leading-relaxed text-white/92"
                      >
                        {msg.text}
                      </div>

                      {/* Modified Files List */}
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

                      {/* Attached Interactive Preview File Card */}
                      {msg.previewCard && (
                        <button
                          type="button"
                          onClick={() => {
                            soundService.playTick();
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
                            <div className="mt-0.5 text-[11px] text-[#30D158] font-semibold">
                              فایل پیش‌نمایش آماده است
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

          {/* Single Clean Bottom Composer (ONE large Send button, zero duplicate inside box!) */}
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
                  placeholder={`به ${gameHandleTag} چی اضافه کنم یا تغییر بدم؟`}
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

          {/* Bottom-to-Top GPU-Only Live Preview Sheet */}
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
                    onClick={() => setPreviewSeed((s) => s + 1)}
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
                      void sendMessage('رفع خطای شناسایی‌شده و بازیابی بازی', true);
                    }}
                  >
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
                  </ErrorBoundary>

                  {previewError && (
                    <div className="micro-pop absolute inset-x-3 bottom-4 z-20 flex items-center justify-between gap-2.5 rounded-[18px] border border-[#FF375F]/40 bg-[#1B0D12]/95 px-3.5 py-2.5">
                      <span className="text-[11.5px] font-bold text-[#FF859D]">
                        بازی یه باگی داره، می‌خوای رفعش کنم؟
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewOpen(false);
                          void sendMessage('رفع خطای شناسایی‌شده و بازیابی بازی', true);
                        }}
                        className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
                      >
                        رفع خطا
                      </button>
                    </div>
                  )}
                </div>

                {/* Bottom Action Bar inside Preview */}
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

          {/* Bilingual 2-Step Pre-Build Question Flow (new game first build prompt ONLY) */}
          <PreBuildQuestionFlow
            open={qaOpen}
            language={qaLang}
            questions={qaQuestions}
            onCancel={() => {
              setQaOpen(false);
              setPendingBuildResponse(null);
              onToast('در صورت نیاز دوباره برام بنویس');
            }}
            onComplete={handleCompleteQa}
          />
        </>
      )}
    </div>
  );
});
