import { memo, useEffect, useMemo, useState } from 'react';
import type { DraftItem, EngineId, GameConfig, GameItem } from '../types/app';
import { EDITORIAL_PALETTES, toPersianDigits } from '../data/initialData';
import {
  createGameFromPrompt,
  type InteractionMode,
} from '../services/promptMutator';
import {
  applyPreBuildAnswers,
  preBuildQuestionService,
  type PreBuildOption,
  type PreBuildQuestion,
  type PromptLanguage,
} from '../services/preBuildQuestionService';
import { generateAutoCover } from '../services/coverService';
import { soundService } from '../services/soundService';
import { useVisualViewportInset } from '../hooks/useVisualViewportInset';
import { BoltIcon, CloseIcon, PlayIcon, SlidersIcon, TrashIcon } from './Icons';
import { GamePosterArtwork } from './GamePosterArtwork';
import { ErrorBoundary } from './ErrorBoundary';
import { PreBuildQuestionFlow } from './PreBuildQuestionFlow';
import { CircularBuildRing } from './DraftsView';
import type { EditorSubmitPayload, EditorTarget } from './GameEditorView';

interface CreateStudioSheetProps {
  open: boolean;
  springEnabled: boolean;
  drafts: DraftItem[];
  userHandle: string;
  initialTab?: StudioTab;
  onClose: () => void;
  onQueueBuild: (payload: EditorSubmitPayload) => void;
  onOpenEditorTarget: (target: EditorTarget) => void;
  onPlayDraft: (draft: DraftItem) => void;
  onPublishDraft: (draft: DraftItem) => void;
  onDeleteDraft: (id: string) => void;
  onToast: (msg: string) => void;
}

export type StudioTab = 'prompt' | 'templates' | 'drafts';
type TemplateCategory = 'همه' | 'آرکید' | 'پازل سرعتی' | 'لمسی و ASMR' | 'هنر تعاملی';

interface StudioTemplate {
  id: string;
  title: string;
  subtitle: string;
  templateCategory: Exclude<TemplateCategory, 'همه'>;
  gameCategory: GameItem['category'];
  engineId: Exclude<EngineId, 'custom-html'>;
  posterVariant: string;
  interactionMode: InteractionMode;
  config: GameConfig;
}

const QUICK_PROMPTS = [
  'بازی توپی سریع با تم بنفش تیره و امتیاز دوبرابر',
  'حباب‌های نرم ASMR و آرامش‌بخش برای تمرکز',
  'برج کاغذی مینیمال با کمبوی سریع',
  'پرش پشت‌بوم با جاذبه کم و موانع بزرگ‌تر',
  'Fast reflex arcade game with dark violet theme',
];

const STUDIO_TEMPLATES: StudioTemplate[] = [
  {
    id: 'tpl-spark-pro',
    title: 'توپ جرقه شبانه',
    subtitle: 'آجرشکن رفلکسی با کنترل سوایپ',
    templateCategory: 'آرکید',
    gameCategory: 'آرکید',
    engineId: 'spark-bounce',
    posterVariant: 'spark-neon',
    interactionMode: 'swipe',
    config: {
      speed: 1.05,
      difficulty: 1.0,
      sensitivity: 1.1,
      hueShift: 0,
      paletteId: 'spark-obsidian',
      palette: EDITORIAL_PALETTES[0],
      objectScale: 1,
      soundMood: 'arcade',
      interactionMode: 'swipe',
      extraGrace: true,
    },
  },
  {
    id: 'tpl-hop-moon',
    title: 'پرش بی‌وزن غروب',
    subtitle: 'جاذبه سبک و ریتم روان',
    templateCategory: 'آرکید',
    gameCategory: 'آرکید',
    engineId: 'rooftop-hop',
    posterVariant: 'hop-golden',
    interactionMode: 'tap',
    config: {
      speed: 1.0,
      difficulty: 0.95,
      sensitivity: 1.05,
      hueShift: 0,
      paletteId: 'hop-golden',
      palette: EDITORIAL_PALETTES[6],
      objectScale: 1,
      soundMood: 'crisp',
      interactionMode: 'tap',
      lowGravity: true,
    },
  },
  {
    id: 'tpl-grid-fast',
    title: 'ماتریس سرعتی',
    subtitle: 'واکنش دقیق روی کلیدهای روشن',
    templateCategory: 'پازل سرعتی',
    gameCategory: 'پازل',
    engineId: 'pocket-grid',
    posterVariant: 'pocket-blueprint',
    interactionMode: 'reflex',
    config: {
      speed: 1.15,
      difficulty: 1.1,
      sensitivity: 1.0,
      hueShift: 0,
      paletteId: 'pocket-blueprint',
      palette: EDITORIAL_PALETTES[3],
      gridSize: 4,
      objectScale: 1,
      soundMood: 'crisp',
      interactionMode: 'reflex',
    },
  },
  {
    id: 'tpl-flux-rush',
    title: 'شکار حباب‌ها',
    subtitle: 'ترکاندن زنجیره‌ای هم‌رنگ‌ها',
    templateCategory: 'پازل سرعتی',
    gameCategory: 'پازل',
    engineId: 'flux-pop',
    posterVariant: 'flux-aurora',
    interactionMode: 'swipe',
    config: {
      speed: 1.08,
      difficulty: 1.05,
      sensitivity: 1.05,
      hueShift: 0,
      paletteId: 'flux-aurora',
      palette: EDITORIAL_PALETTES[1],
      objectScale: 1,
      soundMood: 'arcade',
      interactionMode: 'swipe',
      fastCombo: true,
    },
  },
  {
    id: 'tpl-asmr-bubble',
    title: 'حباب آرامش ASMR',
    subtitle: 'صدای نرم و حرکت کشسان ملایم',
    templateCategory: 'لمسی و ASMR',
    gameCategory: 'پازل',
    engineId: 'flux-pop',
    posterVariant: 'flux-aurora',
    interactionMode: 'tap',
    config: {
      speed: 0.78,
      difficulty: 0.72,
      sensitivity: 1.0,
      hueShift: 0,
      paletteId: 'deep-violet',
      palette: EDITORIAL_PALETTES[8],
      objectScale: 1.2,
      soundMood: 'chill',
      interactionMode: 'tap',
      extraGrace: true,
    },
  },
  {
    id: 'tpl-asmr-matcha',
    title: 'چیدن ماچا',
    subtitle: 'برج آرام با نوت‌های نرم',
    templateCategory: 'لمسی و ASMR',
    gameCategory: 'رفلکس',
    engineId: 'studio-stack',
    posterVariant: 'stack-matcha',
    interactionMode: 'tap',
    config: {
      speed: 0.85,
      difficulty: 0.82,
      sensitivity: 1.0,
      hueShift: 0,
      paletteId: 'stack-matcha',
      palette: EDITORIAL_PALETTES[5],
      objectScale: 1,
      soundMood: 'chill',
      interactionMode: 'tap',
      extraGrace: true,
    },
  },
  {
    id: 'tpl-art-ripple',
    title: 'موج‌های شفق',
    subtitle: 'اثر موجی تعاملی با لمس دست',
    templateCategory: 'هنر تعاملی',
    gameCategory: 'پازل',
    engineId: 'flux-pop',
    posterVariant: 'spark-crimson',
    interactionMode: 'swipe',
    config: {
      speed: 0.82,
      difficulty: 0.7,
      sensitivity: 1.15,
      hueShift: 12,
      paletteId: 'deep-violet',
      palette: EDITORIAL_PALETTES[8],
      objectScale: 1.25,
      soundMood: 'chill',
      interactionMode: 'swipe',
      extraGrace: true,
    },
  },
  {
    id: 'tpl-art-swiss',
    title: 'مجسمه سوئیسی',
    subtitle: 'چیدمان رنگی مینیمال و تمیز',
    templateCategory: 'هنر تعاملی',
    gameCategory: 'رفلکس',
    engineId: 'studio-stack',
    posterVariant: 'stack-paper',
    interactionMode: 'reflex',
    config: {
      speed: 0.92,
      difficulty: 0.9,
      sensitivity: 1.0,
      hueShift: 0,
      paletteId: 'stack-paper',
      palette: EDITORIAL_PALETTES[4],
      objectScale: 1,
      soundMood: 'crisp',
      interactionMode: 'reflex',
    },
  },
];

export const CreateStudioSheet = memo(function CreateStudioSheet({
  open,
  springEnabled,
  drafts,
  userHandle,
  initialTab,
  onClose,
  onQueueBuild,
  onOpenEditorTarget,
  onPlayDraft,
  onPublishDraft,
  onDeleteDraft,
  onToast,
}: CreateStudioSheetProps) {
  const [hasMounted, setHasMounted] = useState(open);
  const [tab, setTab] = useState<StudioTab>(initialTab ?? 'prompt');
  const [templateCat, setTemplateCat] = useState<TemplateCategory>('همه');
  const [prompt, setPrompt] = useState('');
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('swipe');
  const [isPreparingQa, setIsPreparingQa] = useState(false);

  // Two-step bilingual Pre-Build Q&A state (only for the first prompt)
  const [qaOpen, setQaOpen] = useState(false);
  const [qaLang, setQaLang] = useState<PromptLanguage>('fa');
  const [qaQuestions, setQaQuestions] = useState<[PreBuildQuestion, PreBuildQuestion] | null>(null);
  const [pendingSeed, setPendingSeed] = useState<ReturnType<typeof createGameFromPrompt> | null>(null);

  const keyboardInset = useVisualViewportInset(open);

  useEffect(() => {
    if (open && initialTab) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (open && !hasMounted) {
      setHasMounted(true);
      return;
    }
    if (hasMounted || typeof window === 'undefined') return;
    const t = window.setTimeout(() => setHasMounted(true), 420);
    return () => window.clearTimeout(t);
  }, [open, hasMounted]);

  const filteredTemplates = useMemo(() => {
    if (templateCat === 'همه') return STUDIO_TEMPLATES;
    return STUDIO_TEMPLATES.filter((tpl) => tpl.templateCategory === templateCat);
  }, [templateCat]);

  const editableDrafts = useMemo(() => drafts, [drafts]);

  if (!hasMounted) return null;

  const handleStartPromptBuild = async () => {
    if (isPreparingQa) return;
    const trimmed = prompt.trim();
    if (!trimmed) {
      onToast('پیام یا ایده بازیت رو بنویس');
      return;
    }

    setIsPreparingQa(true);
    try {
      const seed = createGameFromPrompt(trimmed, interactionMode);
      const hint =
        seed.engineId === 'spark-bounce'
          ? 'بکش یا ضربه بزن'
          : seed.engineId === 'flux-pop'
            ? 'هم‌رنگ حلقه رو بترکون'
            : 'ضربه بزن و امتیاز بگیر';

      soundService.playTick();
      setPrompt('');
      // Always start in neutral Studio Chat mode so casual greetings ("سلام", "Hi")
      // NEVER create a draft, @handle tag, or preview card named after the message.
      onOpenEditorTarget({
        source: 'chat',
        id: `chat-${Date.now()}`,
        title: 'دستیار جرقه',
        caption: '',
        hint,
        engineId: seed.engineId,
        posterVariant: seed.posterVariant,
        category: seed.category,
        config: seed.config,
        firstPromptAsked: false,
        initialPrompt: trimmed,
      });
    } finally {
      setIsPreparingQa(false);
    }
  };

  const handleCompleteQa = (answers: [PreBuildOption | null, PreBuildOption | null]) => {
    if (!pendingSeed) return;
    const merged = applyPreBuildAnswers(pendingSeed.config, answers);
    const autoCover = generateAutoCover(
      pendingSeed.title,
      pendingSeed.category,
      merged.config,
      pendingSeed.engineId
    );
    const hint =
      pendingSeed.engineId === 'spark-bounce'
        ? 'بکش یا ضربه بزن'
        : pendingSeed.engineId === 'flux-pop'
          ? 'هم‌رنگ حلقه رو بترکون'
          : 'ضربه بزن و امتیاز بگیر';

    setQaOpen(false);
    setPrompt('');
    setPendingSeed(null);
    setTab('drafts');

    onQueueBuild({
      isRemix: false,
      title: pendingSeed.title,
      caption:
        merged.summaries.length > 0 ? merged.summaries.join(' · ') : pendingSeed.caption,
      hint,
      engineId: pendingSeed.engineId,
      posterVariant: pendingSeed.posterVariant,
      coverImage: autoCover,
      category: pendingSeed.category,
      config: merged.config,
      buildPrompt: prompt.trim(),
      firstPromptAsked: true,
    });
  };

  const handlePickTemplate = (tpl: StudioTemplate) => {
    soundService.playTick();
    onOpenEditorTarget({
      source: 'template',
      id: tpl.id,
      title: tpl.title,
      caption: tpl.subtitle,
      hint: 'ضربه بزن و امتیاز بگیر',
      engineId: tpl.engineId,
      posterVariant: tpl.posterVariant,
      category: tpl.gameCategory,
      config: { ...tpl.config, palette: { ...tpl.config.palette } },
      firstPromptAsked: false,
    });
  };

  const handleOpenDraftEditor = (draft: DraftItem) => {
    if (draft.buildStatus === 'building') return;
    soundService.playTick();
    onOpenEditorTarget({
      source: 'draft',
      id: draft.id,
      title: draft.title,
      caption: draft.caption,
      hint: draft.hint,
      engineId: draft.engineId,
      posterVariant: draft.posterVariant,
      coverImage: draft.coverImage,
      category: draft.category,
      config: { ...draft.config, palette: { ...draft.config.palette } },
      customHtml: draft.customHtml,
      sourceGameId: draft.sourceGameId,
      firstPromptAsked: draft.firstPromptAsked ?? true,
    });
  };

  const sheetTransitionClass = springEnabled ? '' : 'sheet-instant';

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden={!open}
        data-sheet-open={open ? 'true' : 'false'}
        className={`sheet-backdrop ${sheetTransitionClass}`}
      />
      <div
        role="dialog"
        aria-label="استودیو ساخت بازی"
        aria-hidden={!open}
        data-sheet-open={open ? 'true' : 'false'}
        className={`liquid-glass-sheet sheet-panel ${sheetTransitionClass} flex max-h-[90%] flex-col overflow-hidden rounded-t-[32px] pt-2.5`}
      >
        <div className="shrink-0 px-4">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />

          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-[17px] font-extrabold text-white">استودیو جرقه</h2>
              <p className="text-[11px] text-white/50">
                ساخت و مدیریت پیش‌نویس‌های <span dir="ltr">@{userHandle}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer active:scale-90 transition-transform"
            >
              <CloseIcon size={17} />
            </button>
          </div>

          {/* 3-Tab Studio Switcher */}
          <div className="mb-3 flex gap-1 rounded-full bg-white/[0.06] p-1">
            {(
              [
                { id: 'prompt', label: 'با پرامپت' },
                { id: 'templates', label: 'تمپلیت‌ها' },
                { id: 'drafts', label: `پیش‌نویس (${toPersianDigits(editableDrafts.length)})` },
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
                  className={`h-9 flex-1 rounded-full text-[12px] font-bold transition-transform duration-150 active:scale-95 cursor-pointer whitespace-nowrap ${
                    active ? 'bg-white text-[#09090B]' : 'text-white/65'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body (generous bottom clearance so chips never overlap FPS HUD) */}
        <div className="no-scrollbar flex-1 overflow-y-auto px-4 pb-36 pt-1">
          <ErrorBoundary fallbackTitle="خطا در استودیو ساخت" actionLabel="رفع خطا">
            {tab === 'prompt' ? (
              <div className="flex flex-col gap-3.5">
                {/* Unified borderless prompt card (zero browser focus ring / zero nested box) */}
                <div className="glass-static rounded-[22px] p-3.5">
                  <textarea
                    rows={3}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="ایده‌ت رو به فارسی یا انگلیسی بنویس... (مثلاً: بازی حباب آرام با تم بنفش تیره و امتیاز دوبرابر)"
                    className="prompt-input-clean w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-white placeholder:text-white/40"
                  />
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      {(
                        [
                          { id: 'tap', label: 'تپ' },
                          { id: 'swipe', label: 'سوایپ' },
                          { id: 'reflex', label: 'رفلکس' },
                        ] as Array<{ id: InteractionMode; label: string }>
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => {
                            soundService.playTick();
                            setInteractionMode(mode.id);
                          }}
                          className={`rounded-full px-3 py-1.5 text-[11.5px] font-bold cursor-pointer active:scale-95 transition-transform ${
                            interactionMode === mode.id
                              ? 'bg-white text-[#09090B]'
                              : 'bg-white/[0.08] text-white/70'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[11.5px] font-bold text-white/55">ایده‌های سریع</div>
                  <div className="flex flex-wrap gap-1.5 pb-6">
                    {QUICK_PROMPTS.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        onClick={() => {
                          soundService.playTick();
                          setPrompt(qp);
                        }}
                        className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11.5px] text-white/80 cursor-pointer active:scale-95 transition-transform text-right"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="glass-static flex items-center gap-2.5 rounded-[18px] p-3 text-[11.5px] text-white/60">
                  <BoltIcon size={16} className="shrink-0 text-white/80" />
                  <span>
                    ابتدا ۲ سوال کوتاه متناسب با زبانت می‌پرسد و سپس بازی را در پیش‌نویس‌های خودت می‌سازد.
                  </span>
                </div>
              </div>
            ) : tab === 'templates' ? (
              <div className="flex flex-col gap-3">
                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                  {(['همه', 'آرکید', 'پازل سرعتی', 'لمسی و ASMR', 'هنر تعاملی'] as const).map(
                    (cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          soundService.playTick();
                          setTemplateCat(cat);
                        }}
                        className={`shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-bold cursor-pointer active:scale-95 transition-transform ${
                          templateCat === cat
                            ? 'bg-white text-[#09090B]'
                            : 'bg-white/[0.07] text-white/65'
                        }`}
                      >
                        {cat}
                      </button>
                    )
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5 pb-6">
                  {filteredTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handlePickTemplate(tpl)}
                      className="glass-static overflow-hidden rounded-[20px] p-1.5 text-right cursor-pointer active:scale-[0.97] transition-transform"
                    >
                      <div className="relative aspect-[4/3] overflow-hidden rounded-[15px]">
                        <GamePosterArtwork variant={tpl.posterVariant} />
                        <span className="absolute right-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[9.5px] font-bold text-white/90">
                          {tpl.templateCategory}
                        </span>
                      </div>
                      <div className="px-1.5 pb-1 pt-2">
                        <div className="truncate text-[12.5px] font-extrabold text-white">
                          {tpl.title}
                        </div>
                        <div className="truncate text-[10.5px] text-white/50">{tpl.subtitle}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5 pb-6">
                {editableDrafts.length === 0 ? (
                  <div className="glass-static rounded-[20px] p-7 text-center">
                    <div className="text-[13.5px] font-bold text-white">هنوز پیش‌نویسی ذخیره نشده</div>
                    <p className="mt-1 text-[11.5px] text-white/50">
                      یک پرامپت بنویس یا تمپلیت انتخاب کن تا اینجا ساخته شود.
                    </p>
                  </div>
                ) : (
                  editableDrafts.map((draft) => {
                    const owner = draft.creatorHandle || userHandle;
                    if (draft.buildStatus === 'building') {
                      return (
                        <div key={draft.id} className="build-card-shell">
                          <div className="build-card-spinner" aria-hidden="true" />
                          <div className="build-card-ambient" aria-hidden="true" />
                          <div className="build-card-inner flex items-center gap-3 p-3">
                            <CircularBuildRing progress={draft.buildProgress ?? 12} />
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-bold text-[#93C5FD]">در حال ساخت</div>
                              <div className="truncate text-[13.5px] font-extrabold text-white">
                                {draft.title}
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-white/55">
                                {draft.buildStageLabel || 'آماده‌سازی نسخه قابل بازی...'}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={draft.id}
                        className="glass-static flex items-center gap-3 rounded-[20px] p-2.5"
                      >
                        <div className="h-16 w-12 shrink-0 overflow-hidden rounded-xl border border-white/10">
                          <GamePosterArtwork variant={draft.posterVariant} coverImage={draft.coverImage} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-extrabold text-white">
                            {draft.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-white/50">
                            <span dir="ltr">@{owner}</span>
                            <span>·</span>
                            <span>{draft.category}</span>
                          </div>
                          {!draft.isPublished && (
                            <button
                              type="button"
                              onClick={() => onPublishDraft(draft)}
                              className="mt-1.5 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
                            >
                              انتشار در فید
                            </button>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onPlayDraft(draft);
                            }}
                            aria-label={`اجرای ${draft.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#09090B] cursor-pointer active:scale-90 transition-transform"
                          >
                            <PlayIcon size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenDraftEditor(draft)}
                            aria-label={`باز کردن ادیتور ${draft.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer active:scale-90 transition-transform"
                          >
                            <SlidersIcon size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteDraft(draft.id)}
                            aria-label={`حذف ${draft.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF375F]/15 text-[#FF375F] cursor-pointer active:scale-90 transition-transform"
                          >
                            <TrashIcon size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </ErrorBoundary>
        </div>

        {/* Sticky Bottom CTA (Prompt tab only; Templates & Drafts navigate directly) */}
        {tab === 'prompt' && (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#101014] via-[#101014]/94 to-transparent px-4 pb-6 pt-8"
            style={{
              transform:
                keyboardInset > 0
                  ? `translate3d(0, -${keyboardInset}px, 0)`
                  : 'translate3d(0, 0, 0)',
              transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <button
              type="button"
              disabled={isPreparingQa}
              onClick={() => void handleStartPromptBuild()}
              className="pointer-events-auto liquid-glass-bright h-[46px] w-full rounded-full text-[14px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform disabled:opacity-60 will-change-transform"
            >
              {isPreparingQa ? 'در حال آماده‌سازی...' : 'شروع ساخت'}
            </button>
          </div>
        )}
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
  );
});
