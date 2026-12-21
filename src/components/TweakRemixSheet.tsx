import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { GameConfig, GameItem, TweakableMiniGameEngine } from '../types/app';
import { PALETTES_BY_ENGINE, toPersianDigits } from '../data/initialData';
import { createMiniGameEngine } from '../games/registry';
import { SPRING_IOS_SHEET, getSpring } from '../constants/motion';
import { soundService } from '../services/soundService';
import { CloseIcon } from './Icons';
import { ErrorBoundary } from './ErrorBoundary';

interface TweakRemixSheetProps {
  open: boolean;
  game: GameItem | null;
  springEnabled: boolean;
  onClose: () => void;
  onSaveRemix: (baseGame: GameItem, title: string, config: GameConfig) => void;
}

export function TweakRemixSheet({ open, game, springEnabled, onClose, onSaveRemix }: TweakRemixSheetProps) {
  const [title, setTitle] = useState('');
  const [config, setConfig] = useState<GameConfig | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TweakableMiniGameEngine | null>(null);

  useEffect(() => {
    if (open && game) {
      setTitle(`${game.title} (ریمیکس)`);
      setConfig({ ...game.config, palette: { ...game.config.palette } });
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

  const palettes = game ? PALETTES_BY_ENGINE[game.engineId] : [];

  return (
    <AnimatePresence>
      {open && game && config && (
        <motion.div
          role="dialog"
          aria-label="تنظیم و ریمیکس زنده"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={getSpring(SPRING_IOS_SHEET, springEnabled)}
          className="absolute inset-0 z-50 flex flex-col bg-black"
        >
          {/* Top 46%: Live playable game preview */}
          <div ref={stageRef} className="relative h-[46%] shrink-0 overflow-hidden bg-[#18181B]">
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
              <span className="liquid-glass-stage rounded-full px-3 py-1 text-[11px] font-bold text-white">
                پیش‌نمایش زنده
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                className="pointer-events-auto liquid-glass-stage flex h-8 w-8 items-center justify-center rounded-full text-white cursor-pointer"
              >
                <CloseIcon size={16} />
              </button>
            </div>
          </div>

          {/* Bottom 54%: Liquid Glass controls */}
          <div className="liquid-glass-sheet no-scrollbar flex flex-1 flex-col overflow-y-auto rounded-t-[30px] px-4 pb-6 pt-3">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />

            <div className="mb-3">
              <label className="mb-1 block text-[11.5px] font-semibold text-white/60">نام ریمیکس</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-10 w-full rounded-2xl bg-white/10 px-3.5 text-[13px] font-bold text-white focus:outline-none"
              />
            </div>

            {/* Editorial Palettes */}
            <div className="mb-3">
              <div className="mb-1.5 text-[11.5px] font-semibold text-white/60">پالت رنگی</div>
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
                      className={`flex flex-col items-center gap-1 rounded-2xl border p-1.5 transition-all cursor-pointer ${
                        selected ? 'border-white bg-white/14' : 'border-white/10 bg-white/[0.04]'
                      }`}
                    >
                      <span className="flex h-6 w-full overflow-hidden rounded-lg">
                        <span className="flex-1" style={{ backgroundColor: pal.bg }} />
                        <span className="flex-1" style={{ backgroundColor: pal.primary }} />
                        <span className="flex-1" style={{ backgroundColor: pal.surface }} />
                      </span>
                      <span className="truncate max-w-full text-[10px] font-semibold text-white/85">
                        {pal.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Hue slider */}
            <div className="mb-3">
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

            {/* Physics sliders */}
            <div className="grid grid-cols-1 gap-2.5">
              <div>
                <div className="mb-1 flex items-center justify-between text-[11.5px]">
                  <span className="font-semibold text-white/60">سرعت بازی</span>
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
                <div className="mb-1 flex items-center justify-between text-[11.5px]">
                  <span className="font-semibold text-white/60">سختی</span>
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
                <div className="mb-1 flex items-center justify-between text-[11.5px]">
                  <span className="font-semibold text-white/60">حساسیت کنترل</span>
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
            </div>

            <div className="mt-auto pt-4">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  onSaveRemix(game, title.trim() || `${game.title} ریمیکس`, config);
                  soundService.playBonus();
                }}
                className="liquid-glass-bright h-[46px] w-full rounded-full text-[13.5px] font-bold text-[#09090B] cursor-pointer"
              >
                ذخیره و انتشار در فید
              </motion.button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
