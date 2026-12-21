import { memo, useCallback, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { DraftItem } from '../types/app';
import { toPersianDigits } from '../data/initialData';
import { SPRING_TACTILE_TAP, getSpring } from '../constants/motion';
import { soundService } from '../services/soundService';
import { PlayIcon, SlidersIcon, TrashIcon } from './Icons';
import { GamePosterArtwork } from './GamePosterArtwork';
import { IncinerationOverlay } from './IncinerationOverlay';

interface DraftsViewProps {
  drafts: DraftItem[];
  isTabActive?: boolean;
  springEnabled: boolean;
  onPlayDraft: (draft: DraftItem) => void;
  onTweakDraft: (draft: DraftItem) => void;
  onDeleteDraft: (id: string) => void;
  onOpenCreate: () => void;
}

interface DraftCardRowProps {
  draft: DraftItem;
  index: number;
  springEnabled: boolean;
  onPlay: (draft: DraftItem) => void;
  onTweak: (draft: DraftItem) => void;
  onDeleteCommitted: (id: string) => void;
}

const DraftCardRow = memo(function DraftCardRow({
  draft,
  index,
  springEnabled,
  onPlay,
  onTweak,
  onDeleteCommitted,
}: DraftCardRowProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const curtainRef = useRef<HTMLDivElement | null>(null);
  const trashBtnRef = useRef<HTMLButtonElement | null>(null);
  const [phase, setPhase] = useState<'idle' | 'burning' | 'collapsing'>('idle');
  const [trashMouth, setTrashMouth] = useState<{ x: number; y: number } | null>(null);

  const handleIgnite = useCallback(() => {
    if (phase !== 'idle') return;
    // ARCH-FASTDOM-BATCH: Measure trash mouth offset relative to card once before animation
    const cardEl = outerRef.current;
    const btnEl = trashBtnRef.current;
    if (cardEl && btnEl) {
      const cRect = cardEl.getBoundingClientRect();
      const bRect = btnEl.getBoundingClientRect();
      setTrashMouth({
        x: bRect.left - cRect.left + bRect.width * 0.5,
        y: bRect.top - cRect.top + bRect.height * 0.35,
      });
    }
    soundService.playIncinerateSound();
    setPhase('burning');
  }, [phase]);

  const handleBurnComplete = useCallback(() => {
    setPhase('collapsing');
    window.setTimeout(() => {
      onDeleteCommitted(draft.id);
    }, 240);
  }, [draft.id, onDeleteCommitted]);

  return (
    <motion.div
      ref={outerRef}
      initial={springEnabled ? { opacity: 0, y: 18, scale: 0.96 } : false}
      animate={
        phase === 'collapsing'
          ? { height: 0, opacity: 0, marginBottom: -12 }
          : { opacity: 1, y: 0, scale: 1 }
      }
      transition={
        phase === 'collapsing'
          ? { duration: 0.24, ease: [0.4, 0, 0.2, 1] }
          : { delay: springEnabled ? index * 0.04 : 0, ...getSpring(SPRING_TACTILE_TAP, springEnabled) }
      }
      className="relative"
      style={{ overflow: phase === 'collapsing' ? 'hidden' : 'visible' }}
    >
      {/* Card body erased strictly Left-to-Right via GPU-composited scaleX curtain */}
      <div
        ref={bodyRef}
        className="glass-static contain-card flex items-center gap-3 rounded-[22px] p-2.5"
      >
        <button
          type="button"
          onClick={() => onPlay(draft)}
          disabled={phase !== 'idle'}
          aria-label={`اجرای ${draft.title}`}
          className="relative h-[86px] w-[66px] shrink-0 overflow-hidden rounded-[16px] border border-white/10 cursor-pointer disabled:cursor-default"
        >
          <GamePosterArtwork variant={draft.posterVariant} />
        </button>

        <div className="min-w-0 flex-1">
          <div className="truncate text-[14.5px] font-bold text-white">{draft.title}</div>
          <div className="mt-0.5 text-[11.5px] text-white/55">
            {draft.category} · سرعت {toPersianDigits(draft.config.speed.toFixed(1))}x
          </div>
          <p className="mt-1 truncate text-[11.5px] text-white/65">{draft.caption}</p>
        </div>

        <div className="flex shrink-0 flex-col gap-1.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            disabled={phase !== 'idle'}
            onClick={() => onPlay(draft)}
            aria-label={`بازی کردن ${draft.title}`}
            className="liquid-glass-bright flex h-8 w-8 items-center justify-center rounded-full text-[#09090B] cursor-pointer disabled:opacity-60"
          >
            <PlayIcon size={13} />
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            disabled={phase !== 'idle'}
            onClick={() => onTweak(draft)}
            aria-label={`ویرایش ${draft.title}`}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer disabled:opacity-60"
          >
            <SlidersIcon size={14} />
          </motion.button>
          <motion.button
            ref={trashBtnRef}
            type="button"
            whileTap={{ scale: 0.9 }}
            disabled={phase !== 'idle'}
            onClick={handleIgnite}
            aria-label={`حذف ${draft.title}`}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer ${
              phase === 'burning'
                ? 'bg-[#FF453A]/35 text-[#FFD60A]'
                : 'bg-[#FF375F]/16 text-[#FF375F]'
            }`}
          >
            <TrashIcon size={14} lidOpen={phase === 'burning'} />
          </motion.button>
        </div>
      </div>

      {/* Pure-GPU solid #000000 eraser curtain sweeping Left-to-Right */}
      <div
        ref={curtainRef}
        aria-hidden="true"
        className="rounded-[22px]"
        style={{
          position: 'absolute',
          inset: -1,
          background: '#000000',
          transformOrigin: 'left center',
          transform: 'scaleX(0)',
          willChange: 'transform',
          pointerEvents: 'none',
          zIndex: 15,
        }}
      />

      {/* Physical Left-to-Right Fire, Ash & Smoke Overlay */}
      {phase === 'burning' && (
        <IncinerationOverlay
          id={draft.id}
          cardRef={outerRef}
          cardBodyRef={bodyRef}
          curtainRef={curtainRef}
          trashMouthOffset={trashMouth}
          onBurnComplete={handleBurnComplete}
        />
      )}
    </motion.div>
  );
});

export const DraftsView = memo(function DraftsView({
  drafts,
  springEnabled,
  onPlayDraft,
  onTweakDraft,
  onDeleteDraft,
  onOpenCreate,
}: DraftsViewProps) {
  return (
    <div className="no-scrollbar h-full overflow-y-auto bg-black px-4 pb-[118px] pt-3">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-extrabold text-white">ساخته‌ها</h1>
          <p className="text-[12px] text-white/55">پیش‌نویس‌ها و ریمیکس‌های خودت</p>
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={onOpenCreate}
          className="liquid-glass-bright rounded-full px-3.5 py-2 text-[12px] font-bold text-[#09090B] cursor-pointer"
        >
          ساخت جدید
        </motion.button>
      </div>

      {drafts.length === 0 ? (
        <div className="glass-static flex flex-col items-center rounded-[24px] p-8 text-center">
          <span className="text-[15px] font-bold text-white">هنوز چیزی نساختی</span>
          <span className="mt-1.5 text-[12px] text-white/55">
            دکمه + پایین رو بزن یا یه بازی توی فید ریمیکس کن.
          </span>
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={onOpenCreate}
            className="liquid-glass-bright mt-4 h-[38px] rounded-full px-5 text-[12.5px] font-bold text-[#09090B] cursor-pointer"
          >
            ساخت بازی جدید +
          </motion.button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {drafts.map((draft, i) => (
            <DraftCardRow
              key={draft.id}
              draft={draft}
              index={i}
              springEnabled={springEnabled}
              onPlay={onPlayDraft}
              onTweak={onTweakDraft}
              onDeleteCommitted={onDeleteDraft}
            />
          ))}
        </div>
      )}
    </div>
  );
});
