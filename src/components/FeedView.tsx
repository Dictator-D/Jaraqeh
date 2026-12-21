import { useCallback, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { FeedSort, GameItem } from '../types/app';
import { SPRING_FEED_DECK, SPRING_LIQUID_PILL, SPRING_TACTILE_TAP, getSpring } from '../constants/motion';
import { toPersianDigits } from '../data/initialData';
import { hapticService } from '../services/hapticService';
import { frameScheduler } from '../services/frameScheduler';
import { perfMonitor } from '../services/perfMonitor';
import { BellIcon, JaraqehWordmark, MenuIcon, SearchIcon } from './Icons';
import { FeedGameCard } from './FeedGameCard';
import { ErrorBoundary } from './ErrorBoundary';

interface FeedViewProps {
  games: GameItem[];
  currentIndex: number;
  direction: number;
  feedSort: FeedSort;
  unreadNotifications: number;
  bestScores: Record<string, number>;
  likedIds: string[];
  bookmarkedIds: string[];
  followedHandles: string[];
  soundEnabled: boolean;
  showHint: boolean;
  autoNextOnGameOver: boolean;
  springEnabled: boolean;
  isPaused: boolean;
  isTabActive?: boolean;
  onChangeSort: (sort: FeedSort) => void;
  onOpenDrawer: () => void;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
  onScoreUpdate: (gameId: string, score: number, isGameOver: boolean) => void;
  onToggleLike: (gameId: string) => void;
  onOpenComments: (gameId: string) => void;
  onOpenTweak: (game: GameItem) => void;
  onOpenShare: (game: GameItem) => void;
  onToggleBookmark: (gameId: string) => void;
  onToggleMute: () => void;
  onToggleFollow: (handle: string) => void;
  onOpenCreator: (handle: string) => void;
  onNextGame: () => void;
  onPreviousGame: () => void;
}

type GesturePhase = 'idle' | 'tracking' | 'dragging' | 'settling';

/**
 * Bidirectional Zero-Lag Feed View
 * - ARCH-POINTER-FSM: ref-only gesture state machine (idle -> tracking -> dragging -> settling)
 * - ARCH-INPUT-COALESCING: coalesced high-Hz pointermove consumed once per frameScheduler tick
 * - ARCH-FASTDOM-BATCH: direct GPU transform writes on deckContainerRef
 * - ARCH-FEED-LOOKAHEAD: pre-resolves next card metadata & merged config in memory
 */
export function FeedView({
  games,
  currentIndex,
  direction,
  feedSort,
  unreadNotifications,
  bestScores,
  likedIds,
  bookmarkedIds,
  followedHandles,
  soundEnabled,
  showHint,
  autoNextOnGameOver,
  springEnabled,
  isPaused,
  isTabActive = true,
  onChangeSort,
  onOpenDrawer,
  onOpenSearch,
  onOpenNotifications,
  onScoreUpdate,
  onToggleLike,
  onOpenComments,
  onOpenTweak,
  onOpenShare,
  onToggleBookmark,
  onToggleMute,
  onToggleFollow,
  onOpenCreator,
  onNextGame,
  onPreviousGame,
}: FeedViewProps) {
  const safeIndex = currentIndex % Math.max(1, games.length);
  const activeGame = games[safeIndex];

  // ARCH-FEED-LOOKAHEAD: Pre-resolve next game config & metadata in memory
  const nextLookahead = useMemo(() => {
    if (games.length <= 1) return null;
    const next = games[(safeIndex + 1) % games.length];
    return {
      id: next.id,
      title: next.title,
      engineId: next.engineId,
      mergedConfig: { ...next.config, palette: { ...next.config.palette } },
    };
  }, [games, safeIndex]);

  // Keep telemetry context updated with active game title
  useEffect(() => {
    if (isTabActive && activeGame) {
      perfMonitor.setActiveContext('feed', `فید · ${activeGame.title}`);
    }
  }, [isTabActive, activeGame]);

  // Touch the lookahead ref cleanly so TS preserves it and runtime keeps it warm
  const lookaheadRef = useRef(nextLookahead);
  lookaheadRef.current = nextLookahead;

  // ARCH-POINTER-FSM refs (zero React re-renders during drag!)
  const deckContainerRef = useRef<HTMLDivElement | null>(null);
  const gesturePhaseRef = useRef<GesturePhase>('idle');
  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const latestYRef = useRef(0);
  const pointerIdRef = useRef<number | null>(null);
  const dragUnregRef = useRef<(() => void) | null>(null);
  const lastWheelTsRef = useRef(0);
  const settleTimerRef = useRef<number | null>(null);

  const applyDeckTransform = useCallback((dampedY: number, transition = 'none') => {
    const el = deckContainerRef.current;
    if (!el) return;
    el.style.transition = transition;
    el.style.transform = dampedY === 0 ? 'translate3d(0, 0, 0)' : `translate3d(0, ${dampedY.toFixed(1)}px, 0)`;
  }, []);

  const stopCoalescedLoop = useCallback(() => {
    if (dragUnregRef.current) {
      dragUnregRef.current();
      dragUnregRef.current = null;
    }
  }, []);

  const snapBackToIdle = useCallback(() => {
    gesturePhaseRef.current = 'settling';
    applyDeckTransform(0, springEnabled ? 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none');
    if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => {
      gesturePhaseRef.current = 'idle';
      applyDeckTransform(0, 'none');
      settleTimerRef.current = null;
    }, 280);
  }, [applyDeckTransform, springEnabled]);

  const handleChromePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    gesturePhaseRef.current = 'tracking';
    startYRef.current = e.clientY;
    latestYRef.current = e.clientY;
    startTimeRef.current = performance.now();
    pointerIdRef.current = e.pointerId;
  }, []);

  const handleChromePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (gesturePhaseRef.current === 'idle' || gesturePhaseRef.current === 'settling') return;
      if (pointerIdRef.current !== null && e.pointerId !== pointerIdRef.current) return;

      latestYRef.current = e.clientY;
      const deltaY = e.clientY - startYRef.current;

      // 10px dead-zone so taps on Like/Comment/Share/Remix never misfire
      if (gesturePhaseRef.current === 'tracking') {
        if (Math.abs(deltaY) < 10) return;
        gesturePhaseRef.current = 'dragging';

        if (!dragUnregRef.current) {
          dragUnregRef.current = frameScheduler.registerTask('feed-swipe-drag', 'input', () => {
            if (gesturePhaseRef.current !== 'dragging') return;
            const dy = latestYRef.current - startYRef.current;
            const isRubberTop = safeIndex === 0 && dy > 0;
            const damped = isRubberTop ? dy * 0.16 : dy * 0.42;
            const clamped = Math.max(-110, Math.min(isRubberTop ? 44 : 110, damped));
            applyDeckTransform(clamped, 'none');
          });
        }
      }
    },
    [safeIndex, applyDeckTransform]
  );

  const handleChromePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (gesturePhaseRef.current === 'idle' || gesturePhaseRef.current === 'settling') return;
      if (pointerIdRef.current !== null && e.pointerId !== pointerIdRef.current) return;

      stopCoalescedLoop();
      const phase = gesturePhaseRef.current;
      const deltaY = latestYRef.current - startYRef.current;
      const elapsed = Math.max(16, performance.now() - startTimeRef.current);
      const vy = deltaY / elapsed; // px/ms
      pointerIdRef.current = null;

      if (phase !== 'dragging') {
        gesturePhaseRef.current = 'idle';
        return;
      }

      if (deltaY < -38 || vy < -0.45) {
        applyDeckTransform(0, 'none');
        gesturePhaseRef.current = 'idle';
        hapticService.trigger('tap');
        onNextGame();
        return;
      }

      if (deltaY > 38 || vy > 0.45) {
        if (safeIndex > 0) {
          applyDeckTransform(0, 'none');
          gesturePhaseRef.current = 'idle';
          hapticService.trigger('tap');
          onPreviousGame();
          return;
        }
        // Index zero elastic rubber-band feedback
        hapticService.trigger('rubberBand');
      }

      snapBackToIdle();
    },
    [stopCoalescedLoop, applyDeckTransform, safeIndex, onNextGame, onPreviousGame, snapBackToIdle]
  );

  // Throttled mouse wheel on non-canvas chrome zones
  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (isPaused || !isTabActive) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-testid="game-stage"]')) return;
      const now = performance.now();
      if (now - lastWheelTsRef.current < 420) return;
      if (e.deltaY > 28) {
        lastWheelTsRef.current = now;
        onNextGame();
      } else if (e.deltaY < -28) {
        lastWheelTsRef.current = now;
        if (safeIndex > 0) onPreviousGame();
        else hapticService.trigger('rubberBand');
      }
    },
    [isPaused, isTabActive, safeIndex, onNextGame, onPreviousGame]
  );

  // Keyboard ArrowUp / ArrowDown navigation when Feed is active & unlocked
  useEffect(() => {
    if (!isTabActive || isPaused) return;
    const controller = new AbortController();
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        onNextGame();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (safeIndex > 0) onPreviousGame();
        else hapticService.trigger('rubberBand');
      }
    };
    window.addEventListener('keydown', onKeyDown, { signal: controller.signal });
    return () => controller.abort();
  }, [isTabActive, isPaused, safeIndex, onNextGame, onPreviousGame]);

  useEffect(() => {
    return () => {
      stopCoalescedLoop();
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    };
  }, [stopCoalescedLoop]);

  return (
    <div onWheel={handleWheel} className="flex h-full w-full flex-col bg-black overscroll-y-none">
      {/* Top Header (54px, exact spec) — also serves as non-game vertical swipe zone */}
      <header
        onPointerDown={handleChromePointerDown}
        onPointerMove={handleChromePointerMove}
        onPointerUp={handleChromePointerUp}
        onPointerCancel={handleChromePointerUp}
        className="flex h-[54px] shrink-0 items-center justify-between gap-2 bg-black px-3.5 touch-pan-x"
      >
        {/* Right (RTL start): Hamburger + JaraqehWordmark */}
        <div className="flex min-w-0 items-center gap-1.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={onOpenDrawer}
            aria-label="فهرست و پلی‌لیست‌ها"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/90 hover:bg-white/5 cursor-pointer"
          >
            <MenuIcon size={20} />
          </motion.button>
          <JaraqehWordmark height={24} />
        </div>

        {/* Center: "برای تو" / "داغ‌ترین‌ها" */}
        <div className="flex items-center gap-0.5 rounded-full bg-white/[0.08] p-0.5">
          {(
            [
              { id: 'for-you', label: 'برای تو' },
              { id: 'trending', label: 'داغ‌ترین‌ها' },
            ] as const
          ).map((tab) => {
            const active = feedSort === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeSort(tab.id)}
                className={`relative rounded-full px-2.5 py-1 text-[11.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-white/55'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="feed-tab"
                    transition={getSpring(SPRING_LIQUID_PILL, springEnabled)}
                    className="liquid-glass hud-glass absolute inset-0 rounded-full"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Left (RTL end): Search + Bell with #FF375F unread badge */}
        <div className="flex items-center gap-0.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
            onClick={onOpenSearch}
            aria-label="جستجو در کاوش"
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/88 hover:bg-white/5 cursor-pointer"
          >
            <SearchIcon size={20} />
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
            onClick={onOpenNotifications}
            aria-label="اعلان‌ها"
            className="relative flex h-9 w-9 items-center justify-center rounded-full text-white/88 hover:bg-white/5 cursor-pointer"
          >
            <BellIcon size={20} />
            {unreadNotifications > 0 && (
              <span className="tabular-nums absolute right-1 top-1 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[#FF375F] px-1 text-[9.5px] font-bold leading-none text-white">
                {toPersianDigits(unreadNotifications)}
              </span>
            )}
          </motion.button>
        </div>
      </header>

      {/* Direction-Aware GPU-Only Feed Deck Switch */}
      <div
        ref={deckContainerRef}
        className="relative min-h-0 flex-1 overflow-hidden"
        style={{ transform: 'translate3d(0, 0, 0)' }}
      >
        <ErrorBoundary fallbackTitle="اجرای بازی متوقف شد" onRetry={onNextGame}>
          <AnimatePresence mode="sync" custom={direction} initial={false}>
            {activeGame && (
              <motion.div
                key={activeGame.id}
                custom={direction}
                initial={{
                  y: direction >= 0 ? 68 : -68,
                  scale: 0.96,
                  opacity: 0,
                }}
                animate={{ y: 0, scale: 1, opacity: 1 }}
                exit={{
                  y: direction >= 0 ? -52 : 52,
                  scale: 0.94,
                  opacity: 0,
                }}
                transition={getSpring(SPRING_FEED_DECK, springEnabled)}
                className="absolute inset-0"
                style={{ position: 'absolute', inset: 0 }}
              >
                <FeedGameCard
                  game={activeGame}
                  bestScore={bestScores[activeGame.id] ?? 0}
                  liked={likedIds.includes(activeGame.id)}
                  bookmarked={bookmarkedIds.includes(activeGame.id)}
                  followed={followedHandles.includes(activeGame.creatorHandle)}
                  soundEnabled={soundEnabled}
                  showHint={showHint}
                  autoNextOnGameOver={autoNextOnGameOver}
                  springEnabled={springEnabled}
                  isPaused={isPaused || !isTabActive}
                  showPreviousButton={safeIndex > 0}
                  onScoreUpdate={onScoreUpdate}
                  onToggleLike={onToggleLike}
                  onOpenComments={onOpenComments}
                  onOpenTweak={onOpenTweak}
                  onOpenShare={onOpenShare}
                  onToggleBookmark={onToggleBookmark}
                  onToggleMute={onToggleMute}
                  onToggleFollow={onToggleFollow}
                  onOpenCreator={onOpenCreator}
                  onNextGame={onNextGame}
                  onPreviousGame={onPreviousGame}
                  onChromePointerDown={handleChromePointerDown}
                  onChromePointerMove={handleChromePointerMove}
                  onChromePointerUp={handleChromePointerUp}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </ErrorBoundary>
      </div>
    </div>
  );
}
