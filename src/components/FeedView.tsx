import { useCallback, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { FeedSort, GameItem } from '../types/app';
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
  const engineControlRef = useRef<{ pause: () => void; resume: () => void } | null>(null);
  const gesturePhaseRef = useRef<GesturePhase>('idle');
  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const latestYRef = useRef(0);
  const pointerIdRef = useRef<number | null>(null);
  const dragUnregRef = useRef<(() => void) | null>(null);
  const lastWheelTsRef = useRef(0);
  const settleTimerRef = useRef<number | null>(null);
  const wheelResumeTimerRef = useRef<number | null>(null);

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
      if (!isPaused && isTabActive) {
        engineControlRef.current?.resume();
      }
    }, 280);
  }, [applyDeckTransform, springEnabled, isPaused, isTabActive]);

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
        // Immediately pause active Canvas rAF so scroll dragging has zero background contention
        engineControlRef.current?.pause();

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
      engineControlRef.current?.pause();
      if (wheelResumeTimerRef.current !== null) window.clearTimeout(wheelResumeTimerRef.current);
      wheelResumeTimerRef.current = window.setTimeout(() => {
        wheelResumeTimerRef.current = null;
        if (!isPaused && isTabActive) engineControlRef.current?.resume();
      }, 240);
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
      if (wheelResumeTimerRef.current !== null) window.clearTimeout(wheelResumeTimerRef.current);
    };
  }, [stopCoalescedLoop]);

  return (
    <div onWheel={handleWheel} className="flex h-full w-full flex-col bg-black overscroll-y-none">
      {/* Top Header (56px) — also serves as non-game vertical swipe zone */}
      <header
        onPointerDown={handleChromePointerDown}
        onPointerMove={handleChromePointerMove}
        onPointerUp={handleChromePointerUp}
        onPointerCancel={handleChromePointerUp}
        className="relative z-30 flex h-[56px] shrink-0 items-center justify-between gap-2 bg-black px-2.5 touch-pan-x"
      >
        {/* Right (RTL start): 44x44 Hamburger + JaraqehWordmark */}
        <div className="flex min-w-0 items-center gap-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              engineControlRef.current?.pause();
              onOpenDrawer();
            }}
            aria-label="فهرست و پلی‌لیست‌ها"
            className="relative z-20 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/95 active:scale-90 transition-transform will-change-transform cursor-pointer"
          >
            <MenuIcon size={21} />
          </button>
          <JaraqehWordmark height={23} />
        </div>

        {/* Center: High-contrast static scrim for "برای تو" / "داغ‌ترین‌ها" */}
        <div className="feed-tabs-scrim flex shrink-0 items-center gap-0.5 rounded-full p-0.5">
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
                onClick={() => {
                  engineControlRef.current?.pause();
                  onChangeSort(tab.id);
                }}
                className={`relative rounded-full px-2.5 py-1 text-[11.5px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'bg-white text-[#09090B]' : 'text-white/70'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Left (RTL end): Search + Bell with #FF375F unread badge */}
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="جستجو در کاوش"
            className="flex h-10 w-10 items-center justify-center rounded-full text-white/90 active:scale-90 transition-transform cursor-pointer"
          >
            <SearchIcon size={20} />
          </button>
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="اعلان‌ها"
            className="relative flex h-10 w-10 items-center justify-center rounded-full text-white/90 active:scale-90 transition-transform cursor-pointer"
          >
            <BellIcon size={20} />
            {unreadNotifications > 0 && (
              <span className="tabular-nums absolute right-1 top-1 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[#FF375F] px-1 text-[9.5px] font-bold leading-none text-white">
                {toPersianDigits(unreadNotifications)}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Direction-Aware GPU-Only Feed Deck Switch */}
      <div
        ref={deckContainerRef}
        className="contain-feed-card relative min-h-0 flex-1 overflow-hidden"
        style={{ transform: 'translate3d(0, 0, 0)' }}
      >
        <ErrorBoundary fallbackTitle="اجرای بازی متوقف شد" onRetry={onNextGame}>
          <AnimatePresence mode="sync" custom={direction} initial={false}>
            {activeGame && (
              <motion.div
                key={activeGame.id}
                custom={direction}
                initial={{
                  y: direction >= 0 ? 44 : -44,
                  opacity: 0,
                }}
                animate={{ y: 0, opacity: 1 }}
                exit={{
                  y: direction >= 0 ? -36 : 36,
                  opacity: 0,
                }}
                transition={{
                  duration: springEnabled ? 0.2 : 0.01,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="contain-feed-card absolute inset-0"
                style={{ position: 'absolute', inset: 0, willChange: 'transform, opacity' }}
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
                  engineControlRef={engineControlRef}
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
