import { startTransition, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { GameItem } from '../types/app';
import { SPRING_IOS_SHEET, SPRING_TACTILE_TAP, getSpring } from '../constants/motion';
import { toPersianDigits } from '../data/initialData';
import {
  BookmarkIcon,
  JaraqehWordmark,
  ChevronLeftIcon,
  ClockIcon,
  CloseIcon,
  GearIcon,
  HeartIcon,
} from './Icons';
import { GamePosterArtwork } from './GamePosterArtwork';

interface PlaylistsDrawerProps {
  open: boolean;
  games: GameItem[];
  likedIds: string[];
  bookmarkedIds: string[];
  historyCount: number;
  springEnabled: boolean;
  onClose: () => void;
  onSelectFilter: (filter: 'all' | 'mine' | 'following' | 'liked' | 'saved') => void;
  onPlayGame: (gameId: string) => void;
  onOpenSettings: () => void;
  onOpenHistory: () => void;
}

export function PlaylistsDrawer({
  open,
  games,
  likedIds,
  bookmarkedIds,
  historyCount,
  springEnabled,
  onClose,
  onSelectFilter,
  onPlayGame,
  onOpenSettings,
  onOpenHistory,
}: PlaylistsDrawerProps) {
  const [scope, setScope] = useState<'all' | 'mine' | 'following'>('all');

  const collages = [
    {
      id: 'col-day',
      title: 'مسابقه‌ای و رفلکس',
      count: 4,
      variants: ['asphalt-daylight', 'stack-paper', 'rally-midnight', 'stack-matcha'],
      firstGameId: 'game-asphalt-1',
    },
    {
      id: 'col-vibe',
      title: 'پازل و غروب',
      count: 4,
      variants: ['pocket-lavender', 'hop-golden', 'pocket-blueprint', 'hop-clay'],
      firstGameId: 'game-pocket-1',
    },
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
            className="absolute inset-0 z-40 bg-black/55"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={getSpring(SPRING_IOS_SHEET, springEnabled)}
            aria-label="منوی پلی‌لیست‌ها"
            className="liquid-glass-sheet gpu-promoting no-scrollbar absolute inset-y-0 right-0 z-50 flex w-[78%] max-w-[330px] flex-col overflow-y-auto border-l border-white/14 px-4 pb-8 pt-5"
          >
            <div className="mb-5 flex items-center justify-between">
              <JaraqehWordmark height={22} />
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={onClose}
                aria-label="بستن منو"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer"
              >
                <CloseIcon size={17} />
              </motion.button>
            </div>

            {/* Scope segmented tabs */}
            <div className="mb-4 flex items-center gap-1 rounded-full bg-white/[0.07] p-1">
              {(
                [
                  { id: 'all', label: 'همه' },
                  { id: 'mine', label: 'مال من' },
                  { id: 'following', label: 'دنبال‌شده' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    startTransition(() => {
                      setScope(t.id);
                      onSelectFilter(t.id);
                    });
                  }}
                  className={`h-8 flex-1 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer ${
                    scope === t.id ? 'bg-white text-black' : 'text-white/65'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Saved / Liked / History rows */}
            <div className="glass-static mb-5 overflow-hidden rounded-[22px]">
              <button
                type="button"
                onClick={() => {
                  onSelectFilter('liked');
                  onClose();
                }}
                className="flex w-full items-center justify-between border-b border-white/[0.08] px-3.5 py-3 text-right hover:bg-white/[0.04] cursor-pointer"
              >
                <span className="flex items-center gap-2.5 text-[13px] font-semibold text-white">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF375F]/18 text-[#FF375F]">
                    <HeartIcon size={16} filled />
                  </span>
                  لایک‌شده‌ها
                </span>
                <span className="flex items-center gap-1 text-[12px] text-white/55 tabular-nums">
                  {toPersianDigits(likedIds.length)}
                  <ChevronLeftIcon size={15} />
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelectFilter('saved');
                  onClose();
                }}
                className="flex w-full items-center justify-between border-b border-white/[0.08] px-3.5 py-3 text-right hover:bg-white/[0.04] cursor-pointer"
              >
                <span className="flex items-center gap-2.5 text-[13px] font-semibold text-white">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF9F0A]/18 text-[#FF9F0A]">
                    <BookmarkIcon size={16} filled />
                  </span>
                  ذخیره‌شده‌ها
                </span>
                <span className="flex items-center gap-1 text-[12px] text-white/55 tabular-nums">
                  {toPersianDigits(bookmarkedIds.length)}
                  <ChevronLeftIcon size={15} />
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenHistory();
                }}
                className="flex w-full items-center justify-between px-3.5 py-3 text-right hover:bg-white/[0.04] cursor-pointer"
              >
                <span className="flex items-center gap-2.5 text-[13px] font-semibold text-white">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF]/18 text-[#0A84FF]">
                    <ClockIcon size={16} />
                  </span>
                  تاریخچه
                </span>
                <span className="flex items-center gap-1 text-[12px] text-white/55 tabular-nums">
                  {toPersianDigits(historyCount)}
                  <ChevronLeftIcon size={15} />
                </span>
              </button>
            </div>

            {/* 2x2 Collage cards (zero duplicate thumbnails!) */}
            <div className="mb-2 text-[12px] font-bold text-white/60">کلکسیون‌های دست‌چین</div>
            <div className="grid grid-cols-2 gap-2.5">
              {collages.map((col) => (
                <motion.button
                  key={col.id}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
                  onClick={() => {
                    onPlayGame(col.firstGameId);
                    onClose();
                  }}
                  className="glass-static overflow-hidden rounded-[18px] p-1.5 text-right cursor-pointer"
                >
                  <div className="grid aspect-square grid-cols-2 gap-1 overflow-hidden rounded-[12px]">
                    {col.variants.map((v) => (
                      <div key={v} className="overflow-hidden">
                        <GamePosterArtwork variant={v} />
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 px-1">
                    <div className="truncate text-[11.5px] font-bold text-white">{col.title}</div>
                    <div className="text-[10px] text-white/50 tabular-nums">
                      {toPersianDigits(col.count)} بازی
                    </div>
                  </div>
                </motion.button>
              ))}
            </div>

            {/* Quick jump list */}
            <div className="mt-auto pt-6">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="glass-static flex h-[44px] w-full items-center justify-between rounded-full px-4 text-[13px] font-semibold text-white cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <GearIcon size={18} />
                  تنظیمات جرقه
                </span>
                <ChevronLeftIcon size={15} />
              </button>
              <div className="mt-3 text-center text-[10.5px] text-white/35 tabular-nums">
                {toPersianDigits(games.length)} بازی فعال · v3.0.0
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
