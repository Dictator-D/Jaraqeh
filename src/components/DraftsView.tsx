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
  userHandle: string;
  isTabActive?: boolean;
  springEnabled: boolean;
  onPlayDraft: (draft: DraftItem) => void;
  onTweakDraft: (draft: DraftItem) => void;
  onPublishDraft: (draft: DraftItem) => void;
  onDeleteDraft: (id: string) => void;
  onOpenCreate: () => void;
}

export const CircularBuildRing = memo(function CircularBuildRing({
  progress,
}: {
  progress: number;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const r = 24;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center">
      <svg className="h-full w-full -rotate-90" viewBox="0 0 60 60" aria-hidden="true">
        <defs>
          <linearGradient id="jaraqehBuildGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4285F4" />
            <stop offset="38%" stopColor="#06B6D4" />
            <stop offset="72%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
        </defs>
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="4.5"
        />
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke="url(#jaraqehBuildGrad)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 140ms linear' }}
        />
      </svg>
      <span className="absolute text-[11.5px] font-extrabold text-white tabular-nums">
        {toPersianDigits(clamped)}٪
      </span>
    </div>
  );
});

interface DraftCardRowProps {
  draft: DraftItem;
  userHandle: string;
  index: number;
  springEnabled: boolean;
  onPlay: (draft: DraftItem) => void;
  onTweak: (draft: DraftItem) => void;
  onPublish: (draft: DraftItem) => void;
  onDeleteCommitted: (id: string) => void;
}

const DraftCardRow = memo(function DraftCardRow({
  draft,
  userHandle,
  index,
  springEnabled,
  onPlay,
  onTweak,
  onPublish,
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

  const ownerHandle = draft.creatorHandle || userHandle;

  // GPU-only Google-spectrum rotating halo card while draft is building
  if (draft.buildStatus === 'building') {
    const progress = draft.buildProgress ?? 12;
    return (
      <div className="build-card-shell">
        <div className="build-card-spinner" aria-hidden="true" />
        <div className="build-card-ambient" aria-hidden="true" />
        <div className="build-card-inner flex items-center gap-3.5 p-3">
          <CircularBuildRing progress={progress} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#4285F4]" aria-hidden="true" />
              <span className="text-[11px] font-bold text-[#93C5FD]">در حال ساخت</span>
            </div>
            <div className="mt-0.5 truncate text-[14.5px] font-extrabold text-white">
              {draft.title}
            </div>
            <div className="mt-0.5 truncate text-[11.5px] text-white/60">
              {draft.buildStageLabel || 'آماده‌سازی ساختار بازی...'}
            </div>
            <div dir="ltr" className="mt-1 inline-block text-[10.5px] font-semibold text-white/45">
              @{ownerHandle}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      ref={outerRef}
      initial={springEnabled ? { opacity: 0, y: 14, scale: 0.97 } : false}
      animate={
        phase === 'collapsing'
          ? { height: 0, opacity: 0, marginBottom: -12 }
          : { opacity: 1, y: 0, scale: 1 }
      }
      transition={
        phase === 'collapsing'
          ? { duration: 0.24, ease: [0.4, 0, 0.2, 1] }
          : { delay: springEnabled ? Math.min(index, 6) * 0.03 : 0, ...getSpring(SPRING_TACTILE_TAP, springEnabled) }
      }
      className="relative"
      style={{ overflow: phase === 'collapsing' ? 'hidden' : 'visible' }}
    >
      <div
        ref={bodyRef}
        className="glass-static contain-card flex items-center gap-3 rounded-[22px] p-2.5"
      >
        <button
          type="button"
          onClick={() => onPlay(draft)}
          disabled={phase !== 'idle'}
          aria-label={`اجرای ${draft.title}`}
          className="relative h-[92px] w-[70px] shrink-0 overflow-hidden rounded-[16px] border border-white/10 cursor-pointer disabled:cursor-default"
        >
          <GamePosterArtwork variant={draft.posterVariant} coverImage={draft.coverImage} />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[14.5px] font-extrabold text-white">{draft.title}</span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/55">
            <span dir="ltr" className="font-semibold text-white/70">@{ownerHandle}</span>
            <span>·</span>
            <span>{draft.category}</span>
          </div>
          <p className="mt-1 truncate text-[11.5px] text-white/60">{draft.caption}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                draft.isPublished
                  ? 'bg-[#30D158]/16 text-[#30D158]'
                  : 'bg-white/[0.08] text-white/75'
              }`}
            >
              {draft.isPublished ? 'منتشر شده' : 'پیش‌نویس خصوصی'}
            </span>
          </div>
          {!draft.isPublished && (
            <button
              type="button"
              disabled={phase !== 'idle'}
              onClick={() => onPublish(draft)}
              className="liquid-glass-bright mt-2.5 flex h-9 w-full items-center justify-center rounded-full text-[12px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform disabled:opacity-50 will-change-transform"
            >
              انتشار در فید
            </button>
          )}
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
  userHandle,
  springEnabled,
  onPlayDraft,
  onTweakDraft,
  onPublishDraft,
  onDeleteDraft,
  onOpenCreate,
}: DraftsViewProps) {
  return (
    <div className="no-scrollbar h-full overflow-y-auto bg-black px-4 pb-[128px] pt-3">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-extrabold text-white">پیش‌نویس‌ها</h1>
          <p className="text-[12px] text-white/55">
            ساخته‌ها و ریمیکس‌های اختصاصی <span dir="ltr">@{userHandle}</span>
          </p>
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
              userHandle={userHandle}
              index={i}
              springEnabled={springEnabled}
              onPlay={onPlayDraft}
              onTweak={onTweakDraft}
              onPublish={onPublishDraft}
              onDeleteCommitted={onDeleteDraft}
            />
          ))}
        </div>
      )}
    </div>
  );
});
