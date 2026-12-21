import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { GameConfig, GameItem, TweakableMiniGameEngine } from '../types/app';
import { copyTextSafe, PALETTES_BY_ENGINE, toPersianDigits } from '../data/initialData';
import { createMiniGameEngine } from '../games/registry';
import { encodeRemixShareUrl, type SoundMood } from '../services/promptMutator';
import {
  formatGameHandleTag,
  getQuickPromptsForGame,
  remixPromptAdapter,
} from '../services/remixPromptAdapter';
import { soundService } from '../services/soundService';
import { CheckIcon, CloseIcon, LinkIcon, RestartIcon } from './Icons';
import { GamePosterArtwork } from './GamePosterArtwork';
import { ErrorBoundary } from './ErrorBoundary';

interface TweakRemixSheetProps {
  open: boolean;
  game: GameItem | null;
  springEnabled: boolean;
  onClose: () => void;
  onSaveRemix: (baseGame: GameItem, title: string, config: GameConfig) => void;
  onToast: (message: string) => void;
}

function formatUniqueRemixTitle(rawTitle: string): string {
  const base = rawTitle.replace(/(\s*\(ریمیکس\)\s*)+$/g, '').trim();
  return `${base || 'بازی'} (ریمیکس)`;
}

export const TweakRemixSheet = memo(function TweakRemixSheet({
  open,
  game,
  springEnabled,
  onClose,
  onSaveRemix,
  onToast,
}: TweakRemixSheetProps) {
  const [title, setTitle] = useState('');
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [mode, setMode] = useState<'sliders' | 'prompt'>('sliders');
  const [prompt, setPrompt] = useState('');
  const [isApplyingPrompt, setIsApplyingPrompt] = useState(false);
  const [appliedChanges, setAppliedChanges] = useState<string[]>([]);
  const [lastTargetTag, setLastTargetTag] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TweakableMiniGameEngine | null>(null);

  const gameHandleTag = useMemo(
    () => (game ? formatGameHandleTag(game.title) : '@بازی'),
    [game]
  );

  const quickPrompts = useMemo(
    () => (game ? getQuickPromptsForGame(game.engineId) : []),
    [game]
  );

  useEffect(() => {
    if (open && game) {
      setTitle(formatUniqueRemixTitle(game.title));
      setConfig({ ...game.config, palette: { ...game.config.palette } });
      setAppliedChanges([]);
      setLastTargetTag('');
      setPrompt('');
      setCopiedLink(false);
      setIsApplyingPrompt(false);
    }
  }, [open, game]);

  useEffect(() => {
    if (!open || !game || !config || game.engineId === 'custom-html') return;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const engine = createMiniGameEngine(
      game.engineId,
      canvas,
      config,
      0,
      () => {},
      'tweak-preview'
    );
    engineRef.current = engine;
    const rect = stage.getBoundingClientRect();
    engine.resize(rect.width || 390, rect.height || 300);
    engine.start();

    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.contentRect.width > 40 && e.contentRect.height > 40) {
          engine.resize(e.contentRect.width, e.contentRect.height);
        }
      }
    });
    ro.observe(stage);

    return () => {
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, [open, game?.id, game?.engineId]);

  useEffect(() => {
    if (config && engineRef.current) {
      engineRef.current.updateConfig(config);
    }
  }, [config]);

  const patchConfig = (patch: Partial<GameConfig>) => {
    setConfig((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleApplyPrompt = async (rawText?: string) => {
    if (!game || !config || isApplyingPrompt) return;
    const text = (rawText ?? prompt).trim();
    if (!text) return;

    setIsApplyingPrompt(true);
    try {
      const result = await remixPromptAdapter.execute({
        gameId: game.id,
        gameTitle: game.title,
        engineId: game.engineId,
        currentConfig: config,
        promptText: text,
      });

      setConfig(result.nextConfig);
      setAppliedChanges(result.changes);
      setLastTargetTag(result.targetTag);

      if (result.matchedAny) {
        soundService.playBonus();
        onToast(`${toPersianDigits(result.changes.length)} تغییر روی ${result.targetTag} اعمال شد!`);
      } else {
        soundService.playTap();
      }
    } finally {
      setIsApplyingPrompt(false);
    }
  };

  const handleResetOriginal = () => {
    if (!game) return;
    setConfig({ ...game.config, palette: { ...game.config.palette } });
    setAppliedChanges([`تنظیمات ${gameHandleTag} به حالت اصلی برگشت`]);
    setLastTargetTag(gameHandleTag);
    setPrompt('');
    soundService.playToggle(false);
    onToast('تنظیمات به حالت اصلی برگشت');
  };

  const handleShareRemixLink = async () => {
    if (!game || !config) return;
    const safeTitle = formatUniqueRemixTitle(title || game.title);
    const url = encodeRemixShareUrl(game.id, safeTitle, config);
    await copyTextSafe(url);
    setCopiedLink(true);
    soundService.playCopy();
    onToast('لینک ریمیکس کپی شد!');
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const palettes = game ? PALETTES_BY_ENGINE[game.engineId] : [];
  const sheetTransitionClass = springEnabled ? '' : 'sheet-instant';

  return (
    <div
      role="dialog"
      aria-label="تنظیم و ریمیکس زنده"
      aria-hidden={!open}
      data-sheet-open={open && game && config ? 'true' : 'false'}
      className={`sheet-panel ${sheetTransitionClass} inset-0 flex h-full flex-col bg-black`}
    >
      {open && game && config && (
        <>
          {/* Top 42%: Live playable game preview */}
          <div ref={stageRef} className="relative h-[42%] shrink-0 overflow-hidden bg-[#141418]">
            <ErrorBoundary fallbackTitle="خطا در پیش‌نمایش زنده" onRetry={onClose}>
              <canvas
                ref={canvasRef}
                onPointerDown={(e) => {
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  const r = e.currentTarget.getBoundingClientRect();
                  engineRef.current?.triggerPrimaryDown(e.clientX - r.left, e.clientY - r.top);
                }}
                onPointerMove={(e) => {
                  if (!engineRef.current?.triggerPrimaryMove) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  engineRef.current.triggerPrimaryMove(e.clientX - r.left, e.clientY - r.top);
                }}
                onPointerUp={() => engineRef.current?.triggerPrimaryUp()}
                onPointerCancel={() => engineRef.current?.triggerPrimaryUp()}
                className="block h-full w-full touch-none cursor-pointer"
              />
            </ErrorBoundary>
            <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between">
              <span className="hud-crystal rounded-full px-3 py-1 text-[11px] font-bold text-white">
                پیش‌نمایش زنده
              </span>
              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResetOriginal}
                  aria-label="بازگردانی به حالت اصلی"
                  title="بازگردانی به اصلی"
                  className="hud-crystal flex h-8 w-8 items-center justify-center rounded-full text-white cursor-pointer"
                >
                  <RestartIcon size={15} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="بستن"
                  className="hud-crystal flex h-8 w-8 items-center justify-center rounded-full text-white cursor-pointer"
                >
                  <CloseIcon size={16} />
                </button>
              </div>
            </div>
          </div>

          {/* Bottom 58%: Dual-Mode Controls (Sliders + Prompt) */}
          <div className="liquid-glass-sheet no-scrollbar flex flex-1 flex-col overflow-y-auto rounded-t-[30px] px-4 pb-6 pt-3">
            <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-white/20" />

            {/* Mode Switcher */}
            <div className="mb-3 flex gap-1 rounded-full bg-white/[0.06] p-1">
              <button
                type="button"
                onClick={() => {
                  soundService.playTick();
                  setMode('sliders');
                }}
                className={`h-8 flex-1 rounded-full text-[12px] font-bold cursor-pointer ${
                  mode === 'sliders' ? 'bg-white text-[#09090B]' : 'text-white/65'
                }`}
              >
                اسلایدرها
              </button>
              <button
                type="button"
                onClick={() => {
                  soundService.playTick();
                  setMode('prompt');
                }}
                className={`h-8 flex-1 rounded-full text-[12px] font-bold cursor-pointer ${
                  mode === 'prompt' ? 'bg-white text-[#09090B]' : 'text-white/65'
                }`}
              >
                ریمیکس با پرامپت
              </button>
            </div>

            {mode === 'prompt' ? (
              <div className="flex flex-col gap-3">
                {/* Prompt Box with persistent @game-name reference chip */}
                <div className="glass-static rounded-[22px] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/[0.07] pb-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-white/14 bg-white/[0.08] py-1 pl-2.5 pr-1 text-[11.5px] font-bold text-white">
                      <span className="h-5 w-5 shrink-0 overflow-hidden rounded-full border border-white/15">
                        <GamePosterArtwork variant={game.posterVariant} />
                      </span>
                      <span dir="rtl" className="truncate">
                        {gameHandleTag}
                      </span>
                    </span>
                    <span className="shrink-0 text-[10.5px] font-medium text-white/45">
                      مخاطب دستور
                    </span>
                  </div>

                  <textarea
                    rows={2}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder={`دستور به ${gameHandleTag}... (مثلاً: سرعت ۲ برابر شه یا تمش بنفش تیره شه)`}
                    className="w-full resize-none bg-transparent text-[13px] leading-relaxed text-white placeholder:text-white/40 focus:outline-none"
                  />

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleResetOriginal}
                      className="rounded-full bg-white/[0.08] px-3 py-1.5 text-[11px] font-bold text-white/75 cursor-pointer active:scale-95 transition-transform"
                    >
                      بازگردانی به اصلی
                    </button>
                    <button
                      type="button"
                      disabled={isApplyingPrompt}
                      onClick={() => void handleApplyPrompt()}
                      className="liquid-glass-bright rounded-full px-4 py-1.5 text-[11.5px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform disabled:opacity-60"
                    >
                      {isApplyingPrompt ? 'در حال اعمال...' : 'اعمال آنی'}
                    </button>
                  </div>
                </div>

                {/* Tailored Game-Specific Quick Prompt Chips */}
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
                          setPrompt(qp);
                          void handleApplyPrompt(qp);
                        }}
                        className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-medium text-white/82 cursor-pointer active:scale-95 transition-transform"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Applied changes summary referencing @game-name */}
                {appliedChanges.length > 0 && (
                  <div className="glass-static rounded-[18px] p-3">
                    <div className="mb-1.5 text-[10.5px] font-bold text-white/55">
                      خلاصه تغییرات روی {lastTargetTag || gameHandleTag}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {appliedChanges.map((ch, i) => (
                        <span
                          key={i}
                          className="rounded-full border border-[#30D158]/25 bg-[#30D158]/10 px-2.5 py-1 text-[10.5px] font-semibold text-[#30D158]"
                        >
                          {ch}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Existing Sliders + V4.0 Object Size & Sound Mood */
              <div className="flex flex-col gap-2.5">
                <div>
                  <label className="mb-1 block text-[11.5px] font-semibold text-white/60">
                    نام ریمیکس
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="h-9 w-full rounded-2xl bg-white/10 px-3.5 text-[13px] font-bold text-white focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-1 text-[11.5px] font-semibold text-white/60">پالت رنگی</div>
                  <div className="grid grid-cols-4 gap-2">
                    {palettes.map((pal) => {
                      const selected = config.paletteId === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => {
                            soundService.playTick();
                            patchConfig({ paletteId: pal.id, palette: pal });
                          }}
                          className={`flex flex-col items-center gap-1 rounded-2xl border p-1.5 cursor-pointer ${
                            selected ? 'border-white bg-white/14' : 'border-white/10 bg-white/[0.04]'
                          }`}
                        >
                          <span className="flex h-5 w-full overflow-hidden rounded-lg">
                            <span className="flex-1" style={{ backgroundColor: pal.bg }} />
                            <span className="flex-1" style={{ backgroundColor: pal.primary }} />
                            <span className="flex-1" style={{ backgroundColor: pal.surface }} />
                          </span>
                          <span className="truncate max-w-full text-[9.5px] font-semibold text-white/85">
                            {pal.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold text-white/60">تغییر طیف رنگ</span>
                    <span dir="ltr" className="text-white/80 tabular-nums">{config.hueShift}°</span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    step={1}
                    value={config.hueShift}
                    onChange={(e) => patchConfig({ hueShift: Number(e.target.value) })}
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
                      onChange={(e) => patchConfig({ speed: Number(e.target.value) })}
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
                      onChange={(e) => patchConfig({ difficulty: Number(e.target.value) })}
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
                      onChange={(e) => patchConfig({ sensitivity: Number(e.target.value) })}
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
                      onChange={(e) => patchConfig({ objectScale: Number(e.target.value) })}
                      className="ios-slider"
                    />
                  </div>
                </div>

                {/* Sound Mood */}
                <div className="flex gap-1.5 pt-1">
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
                        patchConfig({ soundMood: m.id });
                      }}
                      className={`flex-1 rounded-full py-1.5 text-[10.5px] font-bold cursor-pointer ${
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
            )}

            {/* Bottom Actions: Share Remix Link + Save & Publish */}
            <div className="mt-auto flex gap-2 pt-4">
              <button
                type="button"
                onClick={() => void handleShareRemixLink()}
                aria-label="اشتراک‌گذاری لینک ریمیکس"
                className={`flex h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[12px] font-bold cursor-pointer active:scale-95 transition-transform will-change-transform ${
                  copiedLink ? 'bg-[#30D158] text-[#051409]' : 'glass-static text-white'
                }`}
              >
                {copiedLink ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
                {copiedLink ? 'کپی شد' : 'لینک'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveRemix(game, formatUniqueRemixTitle(title || game.title), config);
                  soundService.playBonus();
                }}
                className="liquid-glass-bright h-[46px] flex-1 rounded-full text-[13.5px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform will-change-transform"
              >
                ذخیره و انتشار در فید
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
});
