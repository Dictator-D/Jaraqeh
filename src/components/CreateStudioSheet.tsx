import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { EngineId, GameConfig, GameItem } from '../types/app';
import { EDITORIAL_PALETTES, STUDIO_STARTERS } from '../data/initialData';
import { SPRING_IOS_SHEET, getSpring } from '../constants/motion';
import { soundService } from '../services/soundService';
import { BoltIcon, CloseIcon, CodeIcon } from './Icons';
import { GamePosterArtwork } from './GamePosterArtwork';
import { ErrorBoundary } from './ErrorBoundary';
import { useVisualViewportInset } from '../hooks/useVisualViewportInset';

interface CreateStudioSheetProps {
  open: boolean;
  springEnabled: boolean;
  onClose: () => void;
  onCreateGame: (payload: {
    title: string;
    caption: string;
    engineId: EngineId;
    posterVariant: string;
    category: GameItem['category'];
    config: GameConfig;
    customHtml?: string;
  }) => void;
}

const DEFAULT_HTML_SNIPPET = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<style>
  body { margin:0; height:100vh; display:flex; flex-direction:column; align-items:center; justify-content:center; background:#F7F5F0; font-family:system-ui; color:#18181B; }
  button { padding:18px 34px; border:0; border-radius:999px; background:#FF375F; color:#fff; font-size:20px; font-weight:800; box-shadow:0 12px 24px rgba(255,55,95,.32); cursor:pointer; }
  #score { font-size:52px; font-weight:900; margin-bottom:20px; }
</style>
</head>
<body>
  <div id="score">0</div>
  <button id="tap">بزن!</button>
  <script>
    let s = 0;
    document.getElementById('tap').onclick = () => {
      s++;
      document.getElementById('score').textContent = s;
    };
  </script>
</body>
</html>`;

export function CreateStudioSheet({ open, springEnabled, onClose, onCreateGame }: CreateStudioSheetProps) {
  const [mode, setMode] = useState<'quick' | 'html'>('quick');
  const keyboardInset = useVisualViewportInset(open);
  const [prompt, setPrompt] = useState('');
  const [vibe, setVibe] = useState<'آروم' | 'سریع' | 'سخت'>('سریع');
  const [powers, setPowers] = useState({
    doublePoints: false,
    extraGrace: true,
    fastCombo: false,
    lowGravity: false,
  });
  const [selectedStarter, setSelectedStarter] = useState(STUDIO_STARTERS[0]);
  const [htmlTitle, setHtmlTitle] = useState('بازی کلیک سریع');
  const [htmlCode, setHtmlCode] = useState(DEFAULT_HTML_SNIPPET);

  const togglePower = (key: keyof typeof powers) => {
    soundService.playToggle(!powers[key]);
    setPowers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleBuildQuick = () => {
    const cleanPrompt = prompt.trim();
    const title = cleanPrompt ? cleanPrompt.slice(0, 26) : `${selectedStarter.title} جدید`;
    const speed = vibe === 'آروم' ? 0.85 : vibe === 'سخت' ? 1.28 : 1.08;
    const difficulty = vibe === 'آروم' ? 0.8 : vibe === 'سخت' ? 1.32 : 1.05;
    onCreateGame({
      title,
      caption: cleanPrompt || `ساخته شده با حس ${vibe} در استودیو جرقه`,
      engineId: selectedStarter.engineId,
      posterVariant: selectedStarter.posterVariant,
      category: selectedStarter.category,
      config: {
        speed,
        difficulty,
        sensitivity: 1.05,
        hueShift: 0,
        paletteId: selectedStarter.palette.id,
        palette: selectedStarter.palette,
        doublePoints: powers.doublePoints,
        extraGrace: powers.extraGrace,
        fastCombo: powers.fastCombo,
        lowGravity: powers.lowGravity,
      },
    });
    setPrompt('');
    soundService.playBonus();
  };

  const handleRunHtml = () => {
    if (!htmlCode.trim()) return;
    onCreateGame({
      title: htmlTitle.trim() || 'مینی‌گیم HTML5',
      caption: 'اجرا شده در سندباکس HTML5 جرقه',
      engineId: 'custom-html',
      posterVariant: 'stack-paper',
      category: 'آرکید',
      config: {
        speed: 1,
        difficulty: 1,
        sensitivity: 1,
        hueShift: 0,
        paletteId: EDITORIAL_PALETTES[4].id,
        palette: EDITORIAL_PALETTES[4],
      },
      customHtml: htmlCode,
    });
    soundService.playBonus();
  };

  const powerOptions: Array<{ key: keyof typeof powers; label: string; desc: string }> = [
    { key: 'doublePoints', label: 'امتیاز ۲ برابر', desc: 'ضریب پایه x2' },
    { key: 'extraGrace', label: 'فرصت بیشتر', desc: 'جان یا حاشیه امن' },
    { key: 'fastCombo', label: 'کمبو سریع', desc: 'رشد تندتر زنجیره' },
    { key: 'lowGravity', label: 'جاذبه سبک', desc: 'مناسب پرش بلند' },
  ];

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 z-40 bg-black/52"
          />
          <motion.div
            role="dialog"
            aria-label="استودیو ساخت بازی"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={getSpring(SPRING_IOS_SHEET, springEnabled)}
            className="liquid-glass-sheet absolute inset-x-0 bottom-0 z-50 flex max-h-[90%] flex-col overflow-hidden rounded-t-[32px] pt-2.5"
          >
            <div className="shrink-0 px-4">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />

              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[17px] font-extrabold text-white">استودیو جرقه</h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="بستن"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer"
                >
                  <CloseIcon size={17} />
                </button>
              </div>

              {/* Mode tabs */}
              <div className="mb-3 flex rounded-full bg-white/[0.08] p-1">
                <button
                  type="button"
                  onClick={() => setMode('quick')}
                  className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-[12.5px] font-bold transition-colors cursor-pointer ${
                    mode === 'quick' ? 'bg-white text-black' : 'text-white/65'
                  }`}
                >
                  <BoltIcon size={15} />
                  ساخت سریع
                </button>
                <button
                  type="button"
                  onClick={() => setMode('html')}
                  className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-[12.5px] font-bold transition-colors cursor-pointer ${
                    mode === 'html' ? 'bg-white text-black' : 'text-white/65'
                  }`}
                >
                  <CodeIcon size={15} />
                  کد HTML5
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="no-scrollbar flex-1 overflow-y-auto px-4 pb-28 pt-1">
              <ErrorBoundary fallbackTitle="خطا در استودیو ساخت">
              {mode === 'quick' ? (
                <div className="flex flex-col gap-4">
                  {/* Prompt card */}
                  <div className="glass-static rounded-[22px] p-3.5">
                    <textarea
                      rows={2}
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="چی تو سرته؟ بنویس بسازیمش..."
                      className="w-full resize-none bg-transparent text-[13.5px] text-white placeholder:text-white/45 focus:outline-none"
                    />
                    <div className="mt-2.5 flex items-center gap-2">
                      {(['آروم', 'سریع', 'سخت'] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => {
                            soundService.playTick();
                            setVibe(v);
                          }}
                          className={`rounded-full px-3.5 py-1.5 text-[11.5px] font-bold transition-colors cursor-pointer ${
                            vibe === v ? 'bg-[#FF375F] text-white' : 'bg-white/10 text-white/75'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Powers & Modes */}
                  <div>
                    <div className="mb-2 text-[12px] font-bold text-white/65">قدرت‌ها و مودها</div>
                    <div className="grid grid-cols-2 gap-2">
                      {powerOptions.map((opt) => {
                        const active = powers[opt.key];
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => togglePower(opt.key)}
                            className={`rounded-[18px] border p-3 text-right transition-colors cursor-pointer ${
                              active
                                ? 'border-[#30D158]/60 bg-[#30D158]/16 text-white'
                                : 'border-white/10 bg-white/[0.04] text-white/75'
                            }`}
                          >
                            <div className="text-[12.5px] font-bold">{opt.label}</div>
                            <div className="text-[10.5px] opacity-70">{opt.desc}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Visual Starter Templates */}
                  <div>
                    <div className="mb-2 text-[12px] font-bold text-white/65">قالب پایه</div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {STUDIO_STARTERS.map((st) => {
                        const selected = selectedStarter.id === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => {
                              soundService.playTick();
                              setSelectedStarter(st);
                            }}
                            className={`relative aspect-[4/3] overflow-hidden rounded-[20px] border-2 text-right transition-transform cursor-pointer ${
                              selected ? 'border-white scale-[0.98]' : 'border-transparent opacity-80'
                            }`}
                          >
                            <GamePosterArtwork variant={st.posterVariant} />
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2.5">
                              <div className="text-[12.5px] font-extrabold text-white">{st.title}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <input
                    type="text"
                    value={htmlTitle}
                    onChange={(e) => setHtmlTitle(e.target.value)}
                    placeholder="نام بازی"
                    className="h-10 rounded-2xl bg-white/10 px-3.5 text-[13px] font-bold text-white focus:outline-none"
                  />
                  <textarea
                    dir="ltr"
                    rows={10}
                    value={htmlCode}
                    onChange={(e) => setHtmlCode(e.target.value)}
                    className="no-scrollbar rounded-2xl border border-white/12 bg-[#0D0D10] p-3 font-mono text-[11.5px] leading-relaxed text-[#E2E8F0] focus:outline-none"
                  />
                </div>
              )}
              </ErrorBoundary>
            </div>

            {/* Pinned Floating Sticky CTA with Dark Fade Scrim & Keyboard Guard */}
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#101014] via-[#101014]/90 to-transparent px-4 pb-6 pt-8"
              style={{
                transform: keyboardInset > 0 ? `translate3d(0, -${keyboardInset}px, 0)` : undefined,
                transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={mode === 'quick' ? handleBuildQuick : handleRunHtml}
                className="pointer-events-auto liquid-glass-bright h-[48px] w-full rounded-full text-[14px] font-extrabold text-[#09090B] cursor-pointer"
              >
                {mode === 'quick' ? 'بساز و ریمیکس کن' : 'اجرا در فید'}
              </motion.button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
