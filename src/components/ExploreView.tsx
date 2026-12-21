import { memo, startTransition, useDeferredValue, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type { GameCategory, GameItem } from '../types/app';
import { formatPersianCount, toPersianDigits } from '../data/initialData';
import { SPRING_TACTILE_TAP, getSpring } from '../constants/motion';
import { CloseIcon, SearchIcon, TrophyIcon, VerifiedBadge } from './Icons';
import { AvatarArtwork, GamePosterArtwork } from './GamePosterArtwork';

interface ExploreViewProps {
  games: GameItem[];
  initialFocusSearch?: boolean;
  isTabActive?: boolean;
  springEnabled: boolean;
  onPlayGame: (gameId: string) => void;
}

const CATEGORIES: GameCategory[] = ['همه', 'آرکید', 'پازل', 'رفلکس'];

export const ExploreView = memo(function ExploreView({
  games,
  initialFocusSearch,
  springEnabled,
  onPlayGame,
}: ExploreViewProps) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [category, setCategory] = useState<GameCategory>('همه');

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return games.filter((g) => {
      const catOk = category === 'همه' || g.category === category;
      if (!catOk) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.creatorHandle.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        g.caption.toLowerCase().includes(q)
      );
    });
  }, [games, deferredQuery, category]);

  return (
    <div className="no-scrollbar h-full overflow-y-auto bg-black px-4 pb-[118px] pt-3">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-[22px] font-extrabold text-white">کاوش</h1>
        <span className="text-[12px] font-medium text-white/50 tabular-nums">
          {toPersianDigits(filtered.length)} بازی
        </span>
      </div>

      {/* Search bar */}
      <div className="glass-static relative mb-3 flex h-[44px] items-center gap-2 rounded-full px-3.5">
        <SearchIcon size={18} className="shrink-0 text-white/55" />
        <input
          type="search"
          autoFocus={initialFocusSearch}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="اسم بازی یا سازنده..."
          aria-label="جستجو در بازی‌ها"
          className="h-full w-full bg-transparent text-[13px] text-white placeholder:text-white/45 focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="پاک کردن جستجو"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/75 cursor-pointer"
          >
            <CloseIcon size={13} />
          </button>
        )}
      </div>

      {/* Category filter strip */}
      <div className="no-scrollbar mb-4 flex items-center gap-2 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <motion.button
              key={cat}
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
              onClick={() => startTransition(() => setCategory(cat))}
              className={`h-[34px] shrink-0 rounded-full px-3.5 text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                active ? 'bg-white text-black' : 'glass-static text-white/75'
              }`}
            >
              {cat}
            </motion.button>
          );
        })}
      </div>

      {/* Sleek Daily Challenge glass banner */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.97 }}
        transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
        onClick={() => onPlayGame('game-stack-1')}
        className="glass-static mb-4 flex w-full items-center justify-between gap-3 rounded-[24px] p-4 text-right cursor-pointer"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#FF375F]">
            <TrophyIcon size={13} />
            <span>چالش امروز</span>
            <span className="text-white/40">·</span>
            <span className="text-white/70 tabular-nums">۰۴:۱۲ مانده</span>
          </div>
          <div className="mt-1 text-[15px] font-extrabold text-white">توی «برج کاغذی» ۱۵ تا بذار</div>
          <div className="mt-0.5 text-[11.5px] text-white/60 tabular-nums">جایزه: ۴۰۰ سکه طلایی</div>
        </div>
        <span className="liquid-glass-bright shrink-0 rounded-full px-3.5 py-2 text-[12px] font-bold text-[#09090B]">
          شروع
        </span>
      </motion.button>

      {/* 2-Column Portrait Grid */}
      {filtered.length === 0 ? (
        <div className="glass-static mt-8 flex flex-col items-center rounded-[24px] p-8 text-center">
          <span className="text-[14px] font-bold text-white">چیزی پیدا نشد</span>
          <span className="mt-1 text-[12px] text-white/55">اسم دیگه‌ای رو امتحان کن یا فیلتر رو بزن روی همه.</span>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {filtered.map((game, i) => (
            <motion.button
              key={game.id}
              type="button"
              initial={springEnabled ? { opacity: 0, y: 18, scale: 0.96 } : false}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: springEnabled ? i * 0.04 : 0, duration: 0.28 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => onPlayGame(game.id)}
              className="contain-card group relative aspect-[3/4] overflow-hidden rounded-[24px] border border-white/12 bg-[#161618] text-right shadow-lg cursor-pointer"
            >
              <GamePosterArtwork variant={game.posterVariant} coverImage={game.coverImage} />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/88 via-black/48 to-transparent" />

              {/* Top-left subtle live count (zero blur) */}
              <div className="hud-crystal absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold text-white tabular-nums">
                <span className="h-1.5 w-1.5 rounded-full bg-[#30D158]" />
                {formatPersianCount(game.livePlayers)}
              </div>

              <div className="absolute inset-x-2.5 bottom-2.5 text-white">
                <div className="truncate text-[13.5px] font-extrabold leading-tight">{game.title}</div>
                <div className="mt-1 flex items-center gap-1.5">
                  <AvatarArtwork avatarId={game.creatorAvatarId} size={18} />
                  <span dir="ltr" className="truncate text-[10.5px] font-medium text-white/80">
                    @{game.creatorHandle}
                  </span>
                  {game.creatorVerified && <VerifiedBadge size={12} />}
                </div>
              </div>
            </motion.button>
          ))}
        </div>
      )}
    </div>
  );
});
