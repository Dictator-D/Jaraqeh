import { memo, useEffect, useMemo, useState } from 'react';
import type { DraftItem, EngineId, GameConfig, GameItem } from '../types/app';
import { EDITORIAL_PALETTES, PALETTES_BY_ENGINE, toPersianDigits } from '../data/initialData';
import {
  autoFixConfig,
  createGameFromPrompt,
  type InteractionMode,
  type SoundMood,
} from '../services/promptMutator';
import { soundService } from '../services/soundService';
import { useVisualViewportInset } from '../hooks/useVisualViewportInset';
import { BoltIcon, CloseIcon, PlayIcon, SlidersIcon, TrashIcon } from './Icons';
import { GamePosterArtwork } from './GamePosterArtwork';
import { ErrorBoundary } from './ErrorBoundary';

interface CreateStudioSheetProps {
  open: boolean;
  springEnabled: boolean;
  drafts: DraftItem[];
  onClose: () => void;
  onCreateGame: (payload: {
    title: string;
    caption: string;
    engineId: Exclude<EngineId, 'custom-html'>;
    posterVariant: string;
    category: GameItem['category'];
    config: GameConfig;
    saveAsDraftOnly?: boolean;
  }) => void;
  onPlayDraft: (draft: DraftItem) => void;
  onDeleteDraft: (id: string) => void;
  onToast: (msg: string) => void;
}

type StudioTab = 'prompt' | 'templates' | 'drafts';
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
  'Fast insane reflex challenge with dark theme',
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
    subtitle: 'برج آرام با نوت‌های پنتاتونیک',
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

interface EditorState {
  title: string;
  caption: string;
  engineId: Exclude<EngineId, 'custom-html'>;
  posterVariant: string;
  category: GameItem['category'];
  config: GameConfig;
  changes: string[];
}

export const CreateStudioSheet = memo(function CreateStudioSheet({
  open,
  springEnabled,
  drafts,
  onClose,
  onCreateGame,
  onPlayDraft,
  onDeleteDraft,
  onToast,
}: CreateStudioSheetProps) {
  const [hasMounted, setHasMounted] = useState(open);
  const [tab, setTab] = useState<StudioTab>('prompt');
  const [templateCat, setTemplateCat] = useState<TemplateCategory>('همه');
  const [prompt, setPrompt] = useState('');
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('swipe');
  const [editor, setEditor] = useState<EditorState | null>(null);
  const keyboardInset = useVisualViewportInset(open);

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

  const editableDrafts = useMemo(
    () => drafts.filter((d) => d.engineId !== 'custom-html'),
    [drafts]
  );

  if (!hasMounted) return null;

  const handleGenerateFromPrompt = () => {
    const generated = createGameFromPrompt(prompt, interactionMode);
    soundService.playBonus();
    setEditor({
      title: generated.title,
      caption: generated.caption,
      engineId: generated.engineId,
      posterVariant: generated.posterVariant,
      category: generated.category,
      config: generated.config,
      changes: generated.changes,
    });
  };

  const handlePickTemplate = (tpl: StudioTemplate) => {
    soundService.playTick();
    setEditor({
      title: tpl.title,
      caption: tpl.subtitle,
      engineId: tpl.engineId,
      posterVariant: tpl.posterVariant,
      category: tpl.gameCategory,
      config: { ...tpl.config, palette: { ...tpl.config.palette } },
      changes: [`تمپلیت «${tpl.title}» آماده شخصی‌سازی است`],
    });
  };

  const handleEditDraft = (draft: DraftItem) => {
    if (draft.engineId === 'custom-html') return;
    soundService.playTick();
    setEditor({
      title: draft.title,
      caption: draft.caption,
      engineId: draft.engineId,
      posterVariant: draft.posterVariant,
      category: draft.category,
      config: { ...draft.config, palette: { ...draft.config.palette } },
      changes: ['بارگذاری از پیش‌نویس'],
    });
  };

  const handleAutoFix = () => {
    if (editor) {
      const fixed = autoFixConfig(editor.config);
      setEditor({ ...editor, config: fixed.config, changes: fixed.changes });
      soundService.playToggle(true);
      onToast('پارامترها خودکار بالانس شدند');
    } else {
      const generated = createGameFromPrompt(prompt, interactionMode);
      const fixed = autoFixConfig(generated.config);
      setEditor({
        title: generated.title,
        caption: generated.caption,
        engineId: generated.engineId,
        posterVariant: generated.posterVariant,
        category: generated.category,
        config: fixed.config,
        changes: fixed.changes,
      });
      soundService.playToggle(true);
      onToast('نسخه بالانس‌شده ساخته شد');
    }
  };

  const handlePublish = (saveAsDraftOnly = false) => {
    if (!editor) return;
    onCreateGame({
      title: editor.title.trim() || 'ساخته جدید جرقه',
      caption: editor.caption.trim() || 'ساخته شده در استودیو جرقه',
      engineId: editor.engineId,
      posterVariant: editor.posterVariant,
      category: editor.category,
      config: editor.config,
      saveAsDraftOnly,
    });
    soundService.playBonus();
    setEditor(null);
    setPrompt('');
  };

  const patchEditorConfig = (patch: Partial<GameConfig>) => {
    setEditor((prev) =>
      prev ? { ...prev, config: { ...prev.config, ...patch } } : prev
    );
  };

  const sheetTransitionClass = springEnabled ? '' : 'sheet-instant';
  const palettes = editor ? PALETTES_BY_ENGINE[editor.engineId] : [];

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
                {editor ? 'شخصی‌سازی بدون کد' : 'ساخت فوری بازی با پرامپت یا تمپلیت'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (editor) setEditor(null);
                else onClose();
              }}
              aria-label={editor ? 'بازگشت' : 'بستن'}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer active:scale-90 transition-transform"
            >
              <CloseIcon size={17} />
            </button>
          </div>

          {/* 3-Tab Studio Switcher (Hidden when editing No-Code tweaks) */}
          {!editor && (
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
                    className={`h-9 flex-1 rounded-full text-[12px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active ? 'bg-white text-[#09090B]' : 'text-white/65'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="no-scrollbar flex-1 overflow-y-auto px-4 pb-28 pt-1">
          <ErrorBoundary fallbackTitle="خطا در استودیو ساخت">
            {editor ? (
              /* NO-CODE TWEAKS EDITOR */
              <div className="flex flex-col gap-3.5">
                <div className="glass-static flex items-center gap-3 rounded-[20px] p-2.5">
                  <div className="h-14 w-12 shrink-0 overflow-hidden rounded-xl border border-white/10">
                    <GamePosterArtwork variant={editor.posterVariant} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <input
                      type="text"
                      value={editor.title}
                      onChange={(e) => setEditor({ ...editor, title: e.target.value })}
                      placeholder="نام بازی"
                      className="w-full bg-transparent text-[14px] font-extrabold text-white focus:outline-none"
                    />
                    <div className="mt-0.5 text-[11px] text-white/55">{editor.category}</div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoFix}
                    className="shrink-0 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer active:scale-95 transition-transform"
                  >
                    اصلاح / Fix
                  </button>
                </div>

                {/* Applied summary pills */}
                {editor.changes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {editor.changes.map((c, idx) => (
                      <span
                        key={idx}
                        className="rounded-full border border-[#30D158]/25 bg-[#30D158]/10 px-2.5 py-1 text-[10.5px] font-semibold text-[#30D158]"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}

                {/* Palettes */}
                <div className="glass-static rounded-[20px] p-3">
                  <div className="mb-2 text-[11.5px] font-bold text-white/70">پالت رنگی</div>
                  <div className="grid grid-cols-4 gap-2">
                    {palettes.map((pal) => {
                      const active = editor.config.paletteId === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => {
                            soundService.playTick();
                            patchEditorConfig({ paletteId: pal.id, palette: pal });
                          }}
                          className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 cursor-pointer ${
                            active ? 'border-white bg-white/12' : 'border-white/10 bg-white/[0.03]'
                          }`}
                        >
                          <span className="flex h-5 w-full overflow-hidden rounded-md">
                            <span className="flex-1" style={{ backgroundColor: pal.bg }} />
                            <span className="flex-1" style={{ backgroundColor: pal.primary }} />
                            <span className="flex-1" style={{ backgroundColor: pal.surface }} />
                          </span>
                          <span className="max-w-full truncate text-[9.5px] font-semibold text-white/80">
                            {pal.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sliders: Speed, Difficulty, Object Size */}
                <div className="glass-static flex flex-col gap-3 rounded-[20px] p-3.5">
                  <div>
                    <div className="mb-1 flex justify-between text-[11.5px]">
                      <span className="text-white/65">سرعت</span>
                      <span className="font-bold text-white tabular-nums">
                        {toPersianDigits(editor.config.speed.toFixed(2))}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.6}
                      step={0.05}
                      value={editor.config.speed}
                      onChange={(e) => patchEditorConfig({ speed: Number(e.target.value) })}
                      className="ios-slider"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-[11.5px]">
                      <span className="text-white/65">سختی</span>
                      <span className="font-bold text-white tabular-nums">
                        {toPersianDigits(editor.config.difficulty.toFixed(2))}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.6}
                      step={0.05}
                      value={editor.config.difficulty}
                      onChange={(e) => patchEditorConfig({ difficulty: Number(e.target.value) })}
                      className="ios-slider"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-[11.5px]">
                      <span className="text-white/65">اندازه آبجکت‌ها</span>
                      <span className="font-bold text-white tabular-nums">
                        {toPersianDigits(Math.round((editor.config.objectScale ?? 1) * 100))}٪
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.4}
                      step={0.05}
                      value={editor.config.objectScale ?? 1}
                      onChange={(e) => patchEditorConfig({ objectScale: Number(e.target.value) })}
                      className="ios-slider"
                    />
                  </div>
                </div>

                {/* Physics toggles + Sound Mood */}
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
                      const active = Boolean(editor.config[opt.key]);
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            soundService.playToggle(!active);
                            patchEditorConfig({ [opt.key]: !active });
                          }}
                          className={`rounded-xl border px-3 py-2 text-[11.5px] font-bold cursor-pointer ${
                            active
                              ? 'border-white/50 bg-white/14 text-white'
                              : 'border-white/10 bg-white/[0.03] text-white/60'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <div className="mb-1.5 text-[11.5px] font-semibold text-white/65">حس صدا</div>
                    <div className="flex gap-1.5">
                      {(
                        [
                          { id: 'crisp', label: 'شفاف' },
                          { id: 'chill', label: 'آرام / ASMR' },
                          { id: 'arcade', label: 'آرکید' },
                        ] as Array<{ id: SoundMood; label: string }>
                      ).map((m) => {
                        const active = (editor.config.soundMood ?? 'crisp') === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              soundService.setMood(m.id);
                              soundService.playTick();
                              patchEditorConfig({ soundMood: m.id });
                            }}
                            className={`flex-1 rounded-full py-1.5 text-[11px] font-bold cursor-pointer ${
                              active ? 'bg-white text-[#09090B]' : 'bg-white/[0.07] text-white/70'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            ) : tab === 'prompt' ? (
              /* TAB 1: CREATE WITH PROMPT */
              <div className="flex flex-col gap-3.5">
                <div className="glass-static rounded-[22px] p-3.5">
                  <textarea
                    rows={3}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="ایده‌ت رو به فارسی یا انگلیسی بنویس... (مثلاً: بازی حباب آرام با تم بنفش تیره و امتیاز دوبرابر)"
                    className="w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-white placeholder:text-white/40 focus:outline-none"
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
                          className={`rounded-full px-3 py-1.5 text-[11.5px] font-bold cursor-pointer ${
                            interactionMode === mode.id
                              ? 'bg-white text-[#09090B]'
                              : 'bg-white/[0.08] text-white/70'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleAutoFix}
                      className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] font-bold text-white/85 cursor-pointer active:scale-95 transition-transform"
                    >
                      اصلاح / Fix
                    </button>
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[11.5px] font-bold text-white/55">ایده‌های سریع</div>
                  <div className="flex flex-wrap gap-1.5">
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
                    موتور هوشمند داخلی پرامپت تو را بدون نیاز به کدنویسی یا کلید API به یک بازی قابل‌اجرا تبدیل می‌کند.
                  </span>
                </div>
              </div>
            ) : tab === 'templates' ? (
              /* TAB 2: READY TEMPLATES */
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
                        className={`shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-bold cursor-pointer ${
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

                <div className="grid grid-cols-2 gap-2.5">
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
              /* TAB 3: SAVED DRAFTS */
              <div className="flex flex-col gap-2.5">
                {editableDrafts.length === 0 ? (
                  <div className="glass-static rounded-[20px] p-7 text-center">
                    <div className="text-[13.5px] font-bold text-white">هنوز پیش‌نویسی ذخیره نشده</div>
                    <p className="mt-1 text-[11.5px] text-white/50">
                      یک پرامپت بنویس یا تمپلیت انتخاب کن تا اینجا ذخیره شود.
                    </p>
                  </div>
                ) : (
                  editableDrafts.map((draft) => (
                    <div
                      key={draft.id}
                      className="glass-static flex items-center gap-3 rounded-[20px] p-2.5"
                    >
                      <div className="h-14 w-12 shrink-0 overflow-hidden rounded-xl border border-white/10">
                        <GamePosterArtwork variant={draft.posterVariant} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-bold text-white">{draft.title}</div>
                        <div className="mt-0.5 text-[10.5px] text-white/50">
                          {draft.category} · سرعت {toPersianDigits(draft.config.speed.toFixed(1))}x
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onPlayDraft(draft);
                          }}
                          aria-label={`اجرای ${draft.title}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#09090B] cursor-pointer"
                        >
                          <PlayIcon size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditDraft(draft)}
                          aria-label={`ادامه ویرایش ${draft.title}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer"
                        >
                          <SlidersIcon size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDraft(draft.id)}
                          aria-label={`حذف ${draft.title}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF375F]/15 text-[#FF375F] cursor-pointer"
                        >
                          <TrashIcon size={14} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </ErrorBoundary>
        </div>

        {/* Sticky Bottom CTA */}
        {(editor || tab === 'prompt') && (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#101014] via-[#101014]/92 to-transparent px-4 pb-6 pt-8"
            style={{
              transform: keyboardInset > 0 ? `translate3d(0, -${keyboardInset}px, 0)` : 'translate3d(0, 0, 0)',
              transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {editor ? (
              <div className="pointer-events-auto flex gap-2">
                <button
                  type="button"
                  onClick={() => handlePublish(true)}
                  className="glass-static h-[46px] flex-1 rounded-full text-[13px] font-bold text-white cursor-pointer active:scale-95 transition-transform"
                >
                  ذخیره پیش‌نویس
                </button>
                <button
                  type="button"
                  onClick={() => handlePublish(false)}
                  className="liquid-glass-bright h-[46px] flex-[1.5] rounded-full text-[13.5px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
                >
                  انتشار در فید
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGenerateFromPrompt}
                className="pointer-events-auto liquid-glass-bright h-[46px] w-full rounded-full text-[14px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
              >
                تولید نسخه قابل بازی
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
});
