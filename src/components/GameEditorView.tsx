import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  EngineId,
  GameConfig,
  GameItem,
  TweakableMiniGameEngine,
} from '../types/app';
import { copyTextSafe, PALETTES_BY_ENGINE, toPersianDigits } from '../data/initialData';
import { createMiniGameEngine } from '../games/registry';
import { encodeRemixShareUrl, type SoundMood } from '../services/promptMutator';
import {
  formatGameHandleTag,
  getQuickPromptsForGame,
  remixPromptAdapter,
} from '../services/remixPromptAdapter';
import {
  applyPreBuildAnswers,
  preBuildQuestionService,
  type PreBuildOption,
  type PreBuildQuestion,
  type PromptLanguage,
} from '../services/preBuildQuestionService';
import { compressCoverFile, generateAutoCover } from '../services/coverService';
import { sanitizeAndFixConfig, validateAndDiagnoseGame } from '../services/errorDetector';
import { soundService } from '../services/soundService';
import {
  CheckIcon,
  CloseIcon,
  LinkIcon,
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

interface GameEditorViewProps {
  open: boolean;
  target: EditorTarget | null;
  springEnabled: boolean;
  userHandle: string;
  onClose: () => void;
  onQueueBuild: (payload: EditorSubmitPayload) => void;
  onToast: (message: string) => void;
}

type EditorTab = 'prompt' | 'tweaks' | 'cover';

function formatCleanRemixTitle(rawTitle: string, isRemix: boolean): string {
  const base = rawTitle.replace(/(\s*\(ریمیکس\)\s*)+$/g, '').trim();
  const safe = base || 'بازی جدید';
  return isRemix ? `${safe} (ریمیکس)` : safe;
}

export const GameEditorView = memo(function GameEditorView({
  open,
  target,
  springEnabled,
  userHandle,
  onClose,
  onQueueBuild,
  onToast,
}: GameEditorViewProps) {
  const [tab, setTab] = useState<EditorTab>('prompt');
  const [title, setTitle] = useState('');
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [previewConfig, setPreviewConfig] = useState<GameConfig | null>(null);
  const [coverImage, setCoverImage] = useState<string | undefined>(undefined);
  const [prompt, setPrompt] = useState('');
  const [pendingPromptText, setPendingPromptText] = useState('');
  const [firstPromptAsked, setFirstPromptAsked] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [previewDirty, setPreviewDirty] = useState(false);
  const [previewActive, setPreviewActive] = useState(false);
  const [previewSeed, setPreviewSeed] = useState(0);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [preparedChanges, setPreparedChanges] = useState<string[]>([]);
  const [isBusyPrompt, setIsBusyPrompt] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // 2-step bilingual Pre-Build Q&A state (only fires on the FIRST prompt)
  const [qaOpen, setQaOpen] = useState(false);
  const [qaLang, setQaLang] = useState<PromptLanguage>('fa');
  const [qaQuestions, setQaQuestions] = useState<[PreBuildQuestion, PreBuildQuestion] | null>(null);
  const [qaBaseConfig, setQaBaseConfig] = useState<GameConfig | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TweakableMiniGameEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const gameHandleTag = useMemo(
    () => (target ? formatGameHandleTag(target.title) : '@بازی'),
    [target]
  );

  const quickPrompts = useMemo(
    () => (target ? getQuickPromptsForGame(target.engineId) : []),
    [target]
  );

  const diagnosis = useMemo(
    () => (target && config ? validateAndDiagnoseGame(config, target.engineId) : { hasIssues: false, issues: [], severity: 'ok' as const }),
    [target, config]
  );

  // Hydrate editor state whenever a new target opens
  useEffect(() => {
    if (open && target) {
      const cloned: GameConfig = { ...target.config, palette: { ...target.config.palette } };
      setTab(target.source === 'template' ? 'tweaks' : 'prompt');
      setTitle(formatCleanRemixTitle(target.title, target.source === 'remix'));
      setConfig(cloned);
      setPreviewConfig({ ...cloned, palette: { ...cloned.palette } });
      setCoverImage(target.coverImage);
      setPrompt('');
      setPendingPromptText('');
      setFirstPromptAsked(Boolean(target.firstPromptAsked));
      setHasUnsavedChanges(false);
      setPreviewDirty(false);
      setPreviewActive(false);
      setPreviewSeed((s) => s + 1);
      setRuntimeError(null);
      setPreparedChanges([]);
      setCopiedLink(false);
      setQaOpen(false);
      setQaQuestions(null);
    }
  }, [open, target?.id, target?.source]);

  // Sandboxed preview engine (starts ONLY when explicitly toggled on, never mutates Feed!)
  useEffect(() => {
    if (!open || !target || !previewConfig || !previewActive || target.engineId === 'custom-html') {
      return;
    }
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    let ro: ResizeObserver | null = null;
    try {
      const engine = createMiniGameEngine(
        target.engineId,
        canvas,
        previewConfig,
        0,
        () => {},
        `editor-preview-${target.id}`
      );
      engineRef.current = engine;
      const rect = stage.getBoundingClientRect();
      engine.resize(rect.width || 360, rect.height || 220);
      engine.start();
      setRuntimeError(null);

      ro = new ResizeObserver((entries) => {
        try {
          for (const e of entries) {
            if (e.contentRect.width > 40 && e.contentRect.height > 40) {
              engine.resize(e.contentRect.width, e.contentRect.height);
            }
          }
        } catch (err) {
          setRuntimeError(err instanceof Error ? err.message : 'خطا در تغییر اندازه پیش‌نمایش');
        }
      });
      ro.observe(stage);
    } catch (err) {
      setRuntimeError(err instanceof Error ? err.message : 'خطا در راه‌اندازی پیش‌نمایش بازی');
      setPreviewActive(false);
    }

    return () => {
      ro?.disconnect();
      try {
        engineRef.current?.destroy();
      } catch {
        // ignore cleanup errors
      }
      engineRef.current = null;
    };
  }, [open, target?.id, target?.engineId, previewActive, previewSeed]);

  // Clean up preview when Editor closes
  useEffect(() => {
    if (!open) {
      setPreviewActive(false);
      setQaOpen(false);
    }
  }, [open]);

  const patchLocalConfig = useCallback((patch: Partial<GameConfig>) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        ...patch,
        palette: patch.palette ? { ...patch.palette } : prev.palette,
      };
      return next;
    });
    setHasUnsavedChanges(true);
    setPreviewDirty(true);
  }, []);

  const handleRefreshPreview = () => {
    if (!config) return;
    soundService.playTick();
    setRuntimeError(null);
    setPreviewConfig({ ...config, palette: { ...config.palette } });
    setPreviewDirty(false);
    setPreviewActive(true);
    setPreviewSeed((s) => s + 1);
  };

  const handleAutoFix = useCallback(() => {
    if (!target) return;
    const repaired = sanitizeAndFixConfig(config, target.engineId);
    setConfig(repaired.config);
    setPreviewConfig({ ...repaired.config, palette: { ...repaired.config.palette } });
    setRuntimeError(null);
    setPreviewDirty(false);
    setPreviewSeed((s) => s + 1);
    setPreparedChanges(repaired.fixes);
    setHasUnsavedChanges(true);
    soundService.playToggle(true);
    onToast('عیب‌یابی و رفع خطا انجام شد');
  }, [target, config, onToast]);

  const handleSubmitPrompt = async (rawText?: string) => {
    if (!target || !config || isBusyPrompt) return;
    const text = (rawText ?? prompt).trim();
    if (!text) {
      onToast(`یه دستور برای ${gameHandleTag} بنویس`);
      return;
    }

    setIsBusyPrompt(true);
    try {
      const result = await remixPromptAdapter.execute({
        gameId: target.id,
        gameTitle: target.title,
        engineId: target.engineId,
        currentConfig: config,
        promptText: text,
      });

      const stagedConfig = result.nextConfig;
      setConfig(stagedConfig);
      setPreparedChanges(result.changes);
      setHasUnsavedChanges(true);
      setPreviewDirty(true);
      setPendingPromptText(text);

      // Only trigger 2-step bilingual Q&A on the VERY FIRST prompt
      if (!firstPromptAsked) {
        const qa = await preBuildQuestionService.generateQuestions({
          promptText: text,
          source: target.source === 'remix' ? 'remix' : 'studio',
          engineId: target.engineId,
          gameTitle: target.title,
        });
        setQaLang(qa.language);
        setQaQuestions(qa.questions);
        setQaBaseConfig(stagedConfig);
        setQaOpen(true);
        soundService.playTick();
      } else {
        soundService.playCopy();
        onToast('تغییرات آماده ورود به صف ساخت شد');
      }
    } finally {
      setIsBusyPrompt(false);
    }
  };

  const handleCompleteQa = (answers: [PreBuildOption | null, PreBuildOption | null]) => {
    if (!target) return;
    const base = qaBaseConfig ?? config ?? target.config;
    const merged = applyPreBuildAnswers(base, answers);
    setQaOpen(false);
    setFirstPromptAsked(true);

    const finalTitle = formatCleanRemixTitle(title || target.title, target.source === 'remix');
    const finalCover =
      coverImage || generateAutoCover(finalTitle, target.category, merged.config, target.engineId);

    onQueueBuild({
      existingDraftId: target.source === 'draft' ? target.id : undefined,
      sourceGameId: target.sourceGameId ?? (target.source === 'remix' ? target.id : undefined),
      isRemix: target.source === 'remix',
      title: finalTitle,
      caption: merged.summaries.length > 0
        ? merged.summaries.join(' · ')
        : target.caption || `ساخته‌شده توسط @${userHandle}`,
      hint: target.hint,
      engineId: target.engineId,
      posterVariant: target.posterVariant,
      coverImage: finalCover,
      category: target.category,
      config: merged.config,
      buildPrompt: pendingPromptText || prompt.trim() || undefined,
      firstPromptAsked: true,
    });
  };

  const handleConfirmQueueBuild = () => {
    if (!target || !config) return;
    const finalTitle = formatCleanRemixTitle(title || target.title, target.source === 'remix');
    const finalCover =
      coverImage || generateAutoCover(finalTitle, target.category, config, target.engineId);

    soundService.playBonus();
    onQueueBuild({
      existingDraftId: target.source === 'draft' ? target.id : undefined,
      sourceGameId: target.sourceGameId ?? (target.source === 'remix' ? target.id : undefined),
      isRemix: target.source === 'remix',
      title: finalTitle,
      caption:
        preparedChanges.length > 0
          ? preparedChanges.slice(0, 2).join(' · ')
          : target.caption || `ساخته‌شده توسط @${userHandle}`,
      hint: target.hint,
      engineId: target.engineId,
      posterVariant: target.posterVariant,
      coverImage: finalCover,
      category: target.category,
      config,
      buildPrompt: prompt.trim() || undefined,
      firstPromptAsked,
    });
  };

  const handlePickCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingCover(true);
    try {
      const compressed = await compressCoverFile(file);
      setCoverImage(compressed);
      setHasUnsavedChanges(true);
      soundService.playCopy();
      onToast('کاور دلخواه با موفقیت فشرده و تنظیم شد');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در بارگذاری کاور');
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleGenerateAutoCover = () => {
    if (!target || !config) return;
    const generated = generateAutoCover(title || target.title, target.category, config, target.engineId);
    if (!generated) {
      onToast('امکان تولید کاور نبود');
      return;
    }
    setCoverImage(generated);
    setHasUnsavedChanges(true);
    soundService.playBonus();
    onToast('کاور خودکار متناسب با تم بازی ساخته شد');
  };

  const handleCopyShareLink = async () => {
    if (!target || !config) return;
    const safeTitle = formatCleanRemixTitle(title || target.title, target.source === 'remix');
    const url = encodeRemixShareUrl(target.sourceGameId ?? target.id, safeTitle, config);
    await copyTextSafe(url);
    setCopiedLink(true);
    soundService.playCopy();
    onToast('لینک ریمیکس کپی شد');
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const hasAnyError = Boolean(runtimeError) || diagnosis.hasIssues;
  const palettes = target ? PALETTES_BY_ENGINE[target.engineId] : [];
  const transitionClass = springEnabled ? '' : 'sheet-instant';

  return (
    <div
      role="dialog"
      aria-label="ادیتور اختصاصی بازی"
      aria-hidden={!open}
      data-editor-open={open && target && config ? 'true' : 'false'}
      className={`editor-panel ${transitionClass} flex h-full flex-col`}
    >
      {open && target && config && (
        <>
          {/* Editor Top Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0c0c10] px-3.5 pb-2.5 pt-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن ادیتور"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-white cursor-pointer active:scale-90 transition-transform will-change-transform"
              >
                <CloseIcon size={17} />
              </button>
              <div className="min-w-0">
                <div className="truncate text-[14.5px] font-extrabold text-white">
                  {target.source === 'remix'
                    ? 'ادیتور ریمیکس'
                    : target.source === 'template'
                      ? 'ادیتور تمپلیت'
                      : 'ادیتور پیش‌نویس'}
                </div>
                <div className="flex items-center gap-1.5 text-[10.5px] text-white/50">
                  <span dir="ltr" className="font-semibold text-white/70">@{userHandle}</span>
                  <span>·</span>
                  <span>{hasUnsavedChanges ? 'آماده افزودن به صف ساخت' : 'بدون تغییر آنی'}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAutoFix}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-extrabold cursor-pointer active:scale-95 transition-transform will-change-transform ${
                hasAnyError
                  ? 'bg-[#FF375F] text-white'
                  : 'border border-white/14 bg-white/[0.07] text-white/90'
              }`}
            >
              رفع خطا
            </button>
          </div>

          {/* Scrollable Loopit-Style Editor Body */}
          <div className="no-scrollbar flex-1 overflow-y-auto px-3.5 pb-36 pt-3">
            {/* Compact Sandboxed Preview Stage */}
            <div
              ref={stageRef}
              className="relative mb-3 h-[196px] overflow-hidden rounded-[22px] border border-white/12 bg-[#121216]"
            >
              {previewActive && target.engineId !== 'custom-html' ? (
                <ErrorBoundary
                  fallbackTitle="خطا در پیش‌نمایش ادیتور"
                  actionLabel="رفع خطا"
                  onErrorDetected={(msg) => setRuntimeError(msg)}
                  onRetry={handleAutoFix}
                >
                  <canvas
                    ref={canvasRef}
                    onPointerDown={(e) => {
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        const r = e.currentTarget.getBoundingClientRect();
                        engineRef.current?.triggerPrimaryDown(e.clientX - r.left, e.clientY - r.top);
                      } catch (err) {
                        setRuntimeError(err instanceof Error ? err.message : 'خطای لمس در پیش‌نمایش');
                      }
                    }}
                    onPointerMove={(e) => {
                      try {
                        if (!engineRef.current?.triggerPrimaryMove) return;
                        const r = e.currentTarget.getBoundingClientRect();
                        engineRef.current.triggerPrimaryMove(e.clientX - r.left, e.clientY - r.top);
                      } catch {
                        // ignore transient pointer move errors
                      }
                    }}
                    onPointerUp={() => engineRef.current?.triggerPrimaryUp()}
                    onPointerCancel={() => engineRef.current?.triggerPrimaryUp()}
                    className="block h-full w-full touch-none cursor-pointer"
                  />
                </ErrorBoundary>
              ) : (
                <div className="relative h-full w-full">
                  <GamePosterArtwork variant={target.posterVariant} coverImage={coverImage} />
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/48 p-4 text-center">
                    <button
                      type="button"
                      onClick={handleRefreshPreview}
                      className="flex h-11 items-center gap-2 rounded-full bg-white px-5 text-[12.5px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform will-change-transform"
                    >
                      <PlayIcon size={14} />
                      <span>اجرای پیش‌نمایش</span>
                    </button>
                    <span className="mt-2 text-[10.5px] font-medium text-white/75">
                      تغییرات فقط بعد از تایید وارد صف ساخت پیش‌نویس می‌شوند
                    </span>
                  </div>
                </div>
              )}

              {/* Preview Top Actions */}
              {previewActive && (
                <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-2">
                  <span className="hud-crystal rounded-full px-2.5 py-1 text-[10.5px] font-bold text-white">
                    {previewDirty ? 'تغییر جدید در انتظار بازسازی' : 'پیش‌نمایش ایزوله'}
                  </span>
                  <div className="pointer-events-auto flex items-center gap-1.5">
                    {previewDirty && (
                      <button
                        type="button"
                        onClick={handleRefreshPreview}
                        className="rounded-full bg-white px-2.5 py-1 text-[10.5px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
                      >
                        بازسازی
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleRefreshPreview}
                      aria-label="شروع دوباره پیش‌نمایش"
                      className="hud-crystal flex h-7 w-7 items-center justify-center rounded-full text-white cursor-pointer active:scale-90 transition-transform"
                    >
                      <RestartIcon size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Auto-Detected Error / Warning Banner with 1-Tap Fix */}
            {hasAnyError && (
              <div className="micro-pop mb-3 flex items-center justify-between gap-3 rounded-[18px] border border-[#FF375F]/35 bg-[#FF375F]/12 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-[11.5px] font-extrabold text-[#FF6985]">
                    {runtimeError ? 'خطای اجرای بازی شناسایی شد' : 'نکته بالانس شناسایی شد'}
                  </div>
                  <div className="mt-0.5 truncate text-[10.5px] text-white/80">
                    {runtimeError || diagnosis.issues[0]}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAutoFix}
                  className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
                >
                  رفع خطا
                </button>
              </div>
            )}

            {/* 3-Tab Dedicated Editor Switcher */}
            <div className="mb-3 flex gap-1 rounded-full bg-white/[0.06] p-1">
              {(
                [
                  { id: 'prompt', label: 'پرامپت' },
                  { id: 'tweaks', label: 'تنظیمات' },
                  { id: 'cover', label: 'کاور بازی' },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      soundService.playTick();
                      setTab(item.id);
                    }}
                    className={`h-8 flex-1 rounded-full text-[12px] font-bold transition-transform duration-150 active:scale-95 cursor-pointer will-change-transform ${
                      active ? 'bg-white text-[#09090B]' : 'text-white/65'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {tab === 'prompt' && (
              <div className="flex flex-col gap-3">
                {/* Unified Borderless Prompt Card (zero blue ring, zero nested rectangle) */}
                <div className="glass-static rounded-[22px] p-3.5">
                  <div className="mb-2 flex items-center justify-between gap-2 pb-1">
                    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-white/[0.09] py-1 pl-2.5 pr-1 text-[11.5px] font-bold text-white">
                      <span className="h-5 w-5 shrink-0 overflow-hidden rounded-full">
                        <GamePosterArtwork variant={target.posterVariant} coverImage={coverImage} />
                      </span>
                      <span dir="rtl" className="truncate">
                        {gameHandleTag}
                      </span>
                    </span>
                    <span className="shrink-0 text-[10.5px] font-medium text-white/45">
                      {firstPromptAsked ? 'ویرایش بعدی' : 'اولین پرامپت'}
                    </span>
                  </div>

                  <textarea
                    rows={3}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder={`دستور به ${gameHandleTag}... (فارسی یا انگلیسی)`}
                    className="prompt-input-clean w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-white placeholder:text-white/38"
                  />

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-[10.5px] text-white/45">
                      {firstPromptAsked
                        ? 'ذخیره در پیش‌نویس'
                        : 'ابتدا ۲ سوال کوتاه دوزبانه می‌پرسد'}
                    </span>
                    <button
                      type="button"
                      disabled={isBusyPrompt}
                      onClick={() => void handleSubmitPrompt()}
                      className="rounded-full bg-white px-4 py-1.5 text-[11.5px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform disabled:opacity-60 will-change-transform"
                    >
                      {isBusyPrompt ? 'در حال بررسی...' : 'ارسال دستور'}
                    </button>
                  </div>
                </div>

                {/* Quick Prompt Chips (with generous bottom padding inside scroll container) */}
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-white/50">
                    پیشنهادهای سریع برای {gameHandleTag}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {quickPrompts.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        onClick={() => {
                          soundService.playTick();
                          setPrompt(qp);
                        }}
                        className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11px] font-medium text-white/82 cursor-pointer active:scale-95 transition-transform will-change-transform"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                </div>

                {preparedChanges.length > 0 && (
                  <div className="micro-pop glass-static rounded-[18px] p-3">
                    <div className="mb-1.5 text-[10.5px] font-bold text-white/55">
                      تغییرات آماده‌شده برای صف ساخت
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {preparedChanges.map((ch, i) => (
                        <span
                          key={i}
                          className="rounded-full bg-[#30D158]/14 px-2.5 py-1 text-[10.5px] font-semibold text-[#30D158]"
                        >
                          {ch}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'tweaks' && (
              <div className="flex flex-col gap-3">
                <div className="glass-static rounded-[18px] px-3.5 py-2.5">
                  <label className="mb-1 block text-[10.5px] font-semibold text-white/50">
                    نام پیش‌نویس / بازی
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setHasUnsavedChanges(true);
                    }}
                    className="prompt-input-clean w-full bg-transparent text-[13.5px] font-extrabold text-white"
                  />
                </div>

                <div className="glass-static rounded-[20px] p-3">
                  <div className="mb-2 text-[11.5px] font-bold text-white/65">پالت رنگی</div>
                  <div className="grid grid-cols-4 gap-2">
                    {palettes.map((pal) => {
                      const selected = config.paletteId === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => {
                            soundService.playTick();
                            patchLocalConfig({ paletteId: pal.id, palette: pal });
                          }}
                          className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 cursor-pointer active:scale-95 transition-transform ${
                            selected ? 'border-white bg-white/14' : 'border-white/10 bg-white/[0.03]'
                          }`}
                        >
                          <span className="flex h-5 w-full overflow-hidden rounded-md">
                            <span className="flex-1" style={{ backgroundColor: pal.bg }} />
                            <span className="flex-1" style={{ backgroundColor: pal.primary }} />
                            <span className="flex-1" style={{ backgroundColor: pal.surface }} />
                          </span>
                          <span className="max-w-full truncate text-[9.5px] font-semibold text-white/85">
                            {pal.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="glass-static flex flex-col gap-3 rounded-[20px] p-3.5">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11.5px]">
                      <span className="text-white/60">تغییر طیف رنگ</span>
                      <span dir="ltr" className="text-white/85 tabular-nums">{config.hueShift}°</span>
                    </div>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      step={1}
                      value={config.hueShift}
                      onChange={(e) => patchLocalConfig({ hueShift: Number(e.target.value) })}
                      className="ios-slider"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                    <div>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-white/60">سرعت</span>
                        <span className="text-white/85 tabular-nums">{toPersianDigits(config.speed.toFixed(1))}x</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.6}
                        step={0.05}
                        value={config.speed}
                        onChange={(e) => patchLocalConfig({ speed: Number(e.target.value) })}
                        className="ios-slider"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-white/60">سختی</span>
                        <span className="text-white/85 tabular-nums">{toPersianDigits(config.difficulty.toFixed(1))}x</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.6}
                        step={0.05}
                        value={config.difficulty}
                        onChange={(e) => patchLocalConfig({ difficulty: Number(e.target.value) })}
                        className="ios-slider"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-white/60">حساسیت</span>
                        <span className="text-white/85 tabular-nums">{toPersianDigits(config.sensitivity.toFixed(1))}x</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.6}
                        step={0.05}
                        value={config.sensitivity}
                        onChange={(e) => patchLocalConfig({ sensitivity: Number(e.target.value) })}
                        className="ios-slider"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-white/60">اندازه</span>
                        <span className="text-white/85 tabular-nums">
                          {toPersianDigits(Math.round((config.objectScale ?? 1) * 100))}٪
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.75}
                        max={1.4}
                        step={0.05}
                        value={config.objectScale ?? 1}
                        onChange={(e) => patchLocalConfig({ objectScale: Number(e.target.value) })}
                        className="ios-slider"
                      />
                    </div>
                  </div>
                </div>

                <div className="glass-static flex flex-col gap-3 rounded-[20px] p-3.5">
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { key: 'lowGravity', label: 'جاذبه سبک' },
                        { key: 'doublePoints', label: 'امتیاز ۲ برابر' },
                        { key: 'fastCombo', label: 'کمبو سریع' },
                        { key: 'extraGrace', label: 'فرصت بیشتر' },
                      ] as const
                    ).map((opt) => {
                      const active = Boolean(config[opt.key]);
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            soundService.playToggle(!active);
                            patchLocalConfig({ [opt.key]: !active });
                          }}
                          className={`rounded-xl border px-3 py-2 text-[11.5px] font-bold cursor-pointer active:scale-95 transition-transform ${
                            active
                              ? 'border-white/60 bg-white/14 text-white'
                              : 'border-white/10 bg-white/[0.03] text-white/60'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'crisp', label: 'صدای شفاف' },
                        { id: 'chill', label: 'آرام / ASMR' },
                        { id: 'arcade', label: 'آرکید' },
                      ] as Array<{ id: SoundMood; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          soundService.setMood(m.id);
                          soundService.playTick();
                          patchLocalConfig({ soundMood: m.id });
                        }}
                        className={`flex-1 rounded-full py-1.5 text-[10.5px] font-bold cursor-pointer active:scale-95 transition-transform ${
                          (config.soundMood ?? 'crisp') === m.id
                            ? 'bg-white text-[#09090B]'
                            : 'bg-white/[0.07] text-white/65'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'cover' && (
              <div className="glass-static flex flex-col gap-4 rounded-[22px] p-4">
                <div className="flex items-start gap-3.5">
                  <div className="h-[144px] w-[108px] shrink-0 overflow-hidden rounded-[16px] border border-white/14 bg-black">
                    <GamePosterArtwork variant={target.posterVariant} coverImage={coverImage} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-extrabold text-white">کاور اختصاصی بازی</div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-white/55">
                      تصویر دلخواهت را از گوشی آپلود کن (فشرده‌سازی خودکار) یا یک کاور گرافیکی هماهنگ با تم بازی بساز.
                    </p>
                    <div className="mt-3 flex flex-col gap-2">
                      <button
                        type="button"
                        disabled={isUploadingCover}
                        onClick={() => fileInputRef.current?.click()}
                        className="h-9 rounded-full bg-white text-[12px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform disabled:opacity-60 will-change-transform"
                      >
                        {isUploadingCover ? 'در حال فشرده‌سازی...' : 'آپلود کاور دلخواه'}
                      </button>
                      <button
                        type="button"
                        onClick={handleGenerateAutoCover}
                        className="h-9 rounded-full border border-white/15 bg-white/[0.08] text-[12px] font-bold text-white cursor-pointer active:scale-95 transition-transform will-change-transform"
                      >
                        تولید خودکار کاور
                      </button>
                      {coverImage && (
                        <button
                          type="button"
                          onClick={() => {
                            soundService.playTick();
                            setCoverImage(undefined);
                            setHasUnsavedChanges(true);
                          }}
                          className="h-8 rounded-full text-[11px] font-semibold text-white/55 cursor-pointer active:scale-95 transition-transform"
                        >
                          حذف کاور سفارشی
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePickCoverFile(e)}
                  className="hidden"
                />
              </div>
            )}
          </div>

          {/* Sticky Bottom Actions: Copy Link + Queue Build into Studio Drafts */}
          <div className="absolute inset-x-0 bottom-0 flex gap-2 border-t border-white/[0.08] bg-[#0a0a0e] px-4 pb-6 pt-3">
            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              aria-label="کپی لینک ریمیکس"
              className={`flex h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[12px] font-bold cursor-pointer active:scale-95 transition-transform will-change-transform ${
                copiedLink ? 'bg-[#30D158] text-[#051409]' : 'glass-static text-white'
              }`}
            >
              {copiedLink ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
              <span>{copiedLink ? 'کپی شد' : 'لینک'}</span>
            </button>
            <button
              type="button"
              onClick={handleConfirmQueueBuild}
              className="liquid-glass-bright h-[46px] flex-1 rounded-full text-[13.5px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform will-change-transform"
            >
              تایید و ساخت در پیش‌نویس‌ها
            </button>
          </div>

          {/* Bilingual 2-Step Pre-Build Question Flow (first prompt only) */}
          <PreBuildQuestionFlow
            open={qaOpen}
            language={qaLang}
            questions={qaQuestions}
            onCancel={() => setQaOpen(false)}
            onComplete={handleCompleteQa}
          />
        </>
      )}
    </div>
  );
});
