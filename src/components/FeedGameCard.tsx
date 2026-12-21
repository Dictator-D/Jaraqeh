import { memo, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { GameHudSnapshot, GameItem, TweakableMiniGameEngine } from '../types/app';
import { createMiniGameEngine } from '../games/registry';
import { formatPersianCount, toPersianDigits } from '../data/initialData';
import { SPRING_TACTILE_TAP, getSpring } from '../constants/motion';
import {
  ArrowUpIcon,
  BookmarkIcon,
  CommentIcon,
  HeartIcon,
  RestartIcon,
  SharePlaneIcon,
  SlidersIcon,
  TrophyIcon,
  VerifiedBadge,
  VolumeIcon,
} from './Icons';
import { hapticService } from '../services/hapticService';
import { sanitizeAndFixConfig, validateAndDiagnoseGame } from '../services/errorDetector';
import { normalizeRemixTitle } from '../services/titleUtils';
import { AvatarArtwork } from './GamePosterArtwork';
import { HybridSandboxFrame } from './HybridSandboxFrame';

function normalizeDisplayTitle(title: string): string {
  return normalizeRemixTitle(title);
}

interface FeedGameCardProps {
  game: GameItem;
  bestScore: number;
  liked: boolean;
  bookmarked: boolean;
  followed: boolean;
  soundEnabled: boolean;
  showHint: boolean;
  autoNextOnGameOver: boolean;
  springEnabled: boolean;
  isPaused: boolean;
  showPreviousButton?: boolean;
  engineControlRef?: React.MutableRefObject<{ pause: () => void; resume: () => void } | null>;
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
  onPreviousGame?: () => void;
  onChromePointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onChromePointerMove?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onChromePointerUp?: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export const FeedGameCard = memo(function FeedGameCard({
  game,
  bestScore,
  liked,
  bookmarked,
  followed,
  soundEnabled,
  showHint,
  autoNextOnGameOver,
  springEnabled,
  isPaused,
  showPreviousButton = false,
  engineControlRef,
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
  onChromePointerDown,
  onChromePointerMove,
  onChromePointerUp,
}: FeedGameCardProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TweakableMiniGameEngine | null>(null);
  const scoreElRef = useRef<HTMLSpanElement | null>(null);
  const bestElRef = useRef<HTMLSpanElement | null>(null);
  const comboBadgeRef = useRef<HTMLSpanElement | null>(null);
  const liveScoreRef = useRef(0);
  const liveBestRef = useRef(bestScore);
  const liveComboRef = useRef(1);
  const initialBestRef = useRef(bestScore);
  const scoreCallbackRef = useRef(onScoreUpdate);
  scoreCallbackRef.current = onScoreUpdate;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const statusRef = useRef<'playing' | 'gameover'>('playing');
  const startDelayActiveRef = useRef(false);

  const [status, setStatus] = useState<'playing' | 'gameover'>('playing');
  statusRef.current = status;
  const [finalScore, setFinalScore] = useState(0);
  const [finalBest, setFinalBest] = useState(bestScore);
  const [hintDismissed, setHintDismissed] = useState(false);
  const [likeBurstKey, setLikeBurstKey] = useState(0);
  const [detectedError, setDetectedError] = useState<string | null>(null);
  const [recoverySeed, setRecoverySeed] = useState(0);

  // Mount Canvas2D engine once per game id (with real error detection)
  useEffect(() => {
    if (game.engineId === 'custom-html') return;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    liveScoreRef.current = 0;
    liveBestRef.current = bestScore;
    liveComboRef.current = 1;
    initialBestRef.current = bestScore;
    if (scoreElRef.current) scoreElRef.current.textContent = toPersianDigits(0);
    if (bestElRef.current) bestElRef.current.textContent = toPersianDigits(bestScore);
    if (comboBadgeRef.current) {
      comboBadgeRef.current.textContent = '';
      comboBadgeRef.current.style.opacity = '0';
    }
    setStatus('playing');
    setFinalScore(0);
    setFinalBest(bestScore);
    setDetectedError(null);

    const diag = validateAndDiagnoseGame(game.config, game.engineId);
    const safeConfig =
      diag.severity === 'error' ? sanitizeAndFixConfig(game.config, game.engineId).config : game.config;

    let engine: TweakableMiniGameEngine;
    try {
      engine = createMiniGameEngine(
        game.engineId,
        canvas,
        safeConfig,
        bestScore,
        (snapshot: GameHudSnapshot) => {
          if (snapshot.score !== liveScoreRef.current) {
            liveScoreRef.current = snapshot.score;
            if (scoreElRef.current) {
              scoreElRef.current.textContent = toPersianDigits(snapshot.score);
            }
          }
          if (snapshot.best > liveBestRef.current) {
            liveBestRef.current = snapshot.best;
            if (bestElRef.current) {
              bestElRef.current.textContent = toPersianDigits(snapshot.best);
            }
          }
          if (snapshot.combo !== liveComboRef.current) {
            liveComboRef.current = snapshot.combo;
            if (comboBadgeRef.current) {
              if (snapshot.combo > 1) {
                comboBadgeRef.current.textContent = `x${toPersianDigits(snapshot.combo)}`;
                comboBadgeRef.current.style.opacity = '1';
              } else {
                comboBadgeRef.current.style.opacity = '0';
              }
            }
          }
          if (snapshot.status === 'gameover') {
            engine.pause();
            statusRef.current = 'gameover';
            setFinalScore(snapshot.score);
            setFinalBest(Math.max(liveBestRef.current, snapshot.best));
            setStatus('gameover');
            scoreCallbackRef.current(game.id, snapshot.score, true);
          }
        },
        `feed-${game.id}`
      );
      if (diag.severity === 'error') {
        setDetectedError(diag.issues[0] ?? 'تنظیمات بازی نامعتبر بود');
      }
    } catch (err) {
      setDetectedError(err instanceof Error ? err.message : 'خطای اجرای موتور بازی');
      return;
    }

    engineRef.current = engine;
    if (engineControlRef) {
      engineControlRef.current = {
        pause: () => engine.pause(),
        resume: () => {
          if (!isPausedRef.current && statusRef.current === 'playing' && !startDelayActiveRef.current) {
            engine.resume();
          }
        },
      };
    }

    // Defer synchronous layout measurement + first Canvas draw until the 200ms slide settles
    // so zero forced reflow or Canvas startup collides with GPU slide compositing.
    startDelayActiveRef.current = true;
    let ro: ResizeObserver | null = null;
    const startTimer = window.setTimeout(() => {
      startDelayActiveRef.current = false;
      try {
        const rect = stage.getBoundingClientRect();
        engine.resize(rect.width || 390, rect.height || 520);
        engine.start();
        if (isPausedRef.current || statusRef.current !== 'playing') {
          engine.pause();
        }
        ro = new ResizeObserver((entries) => {
          for (const entry of entries) {
            const cr = entry.contentRect;
            if (cr.width > 40 && cr.height > 40) {
              engine.resize(cr.width, cr.height);
            }
          }
        });
        ro.observe(stage);
      } catch (err) {
        setDetectedError(err instanceof Error ? err.message : 'خطا در شروع بازی');
      }
    }, 190);

    return () => {
      window.clearTimeout(startTimer);
      startDelayActiveRef.current = false;
      ro?.disconnect();
      engine.destroy();
      engineRef.current = null;
      if (engineControlRef) engineControlRef.current = null;
      if (liveBestRef.current > initialBestRef.current) {
        scoreCallbackRef.current(game.id, liveBestRef.current, false);
      }
    };
  }, [game.id, game.engineId, engineControlRef, recoverySeed]);

  // Live config mutations (colors/speed/difficulty) without resetting game
  useEffect(() => {
    try {
      engineRef.current?.updateConfig(game.config);
    } catch (err) {
      setDetectedError(err instanceof Error ? err.message : 'خطا در به‌روزرسانی تنظیمات');
    }
  }, [game.config]);

  useEffect(() => {
    if (isPaused || status === 'gameover') {
      engineRef.current?.pause();
    } else if (!startDelayActiveRef.current) {
      engineRef.current?.resume();
    }
  }, [isPaused, status]);

  useEffect(() => {
    setHintDismissed(false);
  }, [game.id]);

  // Optional auto-next on game over from Settings
  useEffect(() => {
    if (status === 'gameover' && autoNextOnGameOver && !isPaused) {
      const t = setTimeout(() => onNextGame(), 1800);
      return () => clearTimeout(t);
    }
  }, [status, autoNextOnGameOver, isPaused, onNextGame]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setHintDismissed(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unsupported
    }
    const rect = e.currentTarget.getBoundingClientRect();
    engineRef.current?.triggerPrimaryDown(e.clientX - rect.left, e.clientY - rect.top);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!engineRef.current?.triggerPrimaryMove) return;
    const rect = e.currentTarget.getBoundingClientRect();
    engineRef.current.triggerPrimaryMove(e.clientX - rect.left, e.clientY - rect.top);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    engineRef.current?.triggerPrimaryUp();
  };

  const handleLikeClick = () => {
    if (!liked) setLikeBurstKey((k) => k + 1);
    onToggleLike(game.id);
  };

  const handleRestart = () => {
    liveScoreRef.current = 0;
    statusRef.current = 'playing';
    if (scoreElRef.current) scoreElRef.current.textContent = toPersianDigits(0);
    setStatus('playing');
    setFinalScore(0);
    engineRef.current?.restart();
    if (!isPausedRef.current && !startDelayActiveRef.current) {
      engineRef.current?.resume();
    }
  };

  const effectiveBest = Math.max(bestScore, finalBest);
  const likeCount = game.likes + (liked ? 1 : 0);

  return (
    <div className="flex h-full w-full flex-col">
      {/* Framed Instant-Play Stage */}
      <div
        ref={stageRef}
        className="contain-card relative mx-[10px] min-h-0 flex-1 overflow-hidden rounded-[28px] border border-white/12 bg-[#161618]"
        style={{ backgroundColor: game.config.palette?.bg || '#161618' }}
        data-testid="game-stage"
        data-game-id={game.id}
        data-game-status={status}
      >
        {game.engineId === 'custom-html' && game.customHtml ? (
          <HybridSandboxFrame
            title={game.title}
            html={game.customHtml}
            paused={isPaused || status === 'gameover'}
            reloadKey={recoverySeed}
            onRuntimeError={(msg) => setDetectedError(msg)}
          />
        ) : (
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="block h-full w-full touch-none select-none cursor-pointer"
            data-testid="game-canvas"
          />
        )}

        {game.isPublishing && (
          <div className="micro-pop absolute inset-0 z-40 flex items-center justify-center bg-black/72 p-6">
            <div className="build-card-shell w-full max-w-[260px]">
              <div className="build-card-spinner" aria-hidden="true" />
              <div className="build-card-ambient" aria-hidden="true" />
              <div className="build-card-inner flex flex-col items-center p-5 text-center">
                <div className="mb-2 h-8 w-8 rounded-full border-2 border-white/20 border-t-white animate-spin" />
                <div className="text-[14px] font-extrabold text-white">در حال منتشر شدن...</div>
                <div className="mt-1 truncate max-w-full text-[11.5px] text-white/60">
                  {normalizeDisplayTitle(game.title)}
                </div>
              </div>
            </div>
          </div>
        )}

        {detectedError && (
          <div className="micro-pop pointer-events-auto absolute inset-x-3 bottom-14 z-30 flex items-center justify-between gap-2.5 rounded-[18px] border border-[#FF375F]/40 bg-[#140a0e]/95 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-extrabold text-[#FF6985]">خطای بازی شناسایی شد</div>
              <div className="truncate text-[10.5px] text-white/80">{detectedError}</div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDetectedError(null);
                setRecoverySeed((s) => s + 1);
              }}
              className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
            >
              رفع خطا
            </button>
          </div>
        )}

        {/* Top Inside-Frame Obsidian Crystal HUD (zero backdrop-filter over active canvas) */}
        {game.engineId !== 'custom-html' && (
          <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-center justify-between gap-2">
            {/* Top-right (RTL start): Score + Best Trophy pill */}
            <div className="hud-crystal flex h-[34px] items-center gap-2.5 rounded-full px-3 text-white">
              <span ref={scoreElRef} className="tabular-nums text-[15px] font-extrabold leading-none">
                {toPersianDigits(0)}
              </span>
              <span
                ref={comboBadgeRef}
                className="tabular-nums text-[10.5px] font-bold text-[#30D158] transition-opacity duration-150"
                style={{ opacity: 0 }}
              />
              <span aria-hidden="true" className="h-3.5 w-px bg-white/20" />
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF9F0A] tabular-nums">
                <TrophyIcon size={13} />
                <span ref={bestElRef}>{toPersianDigits(effectiveBest)}</span>
              </span>
            </div>

            {/* Top-left (RTL end): Restart button + Live Players pill */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <div className="hud-crystal flex h-[34px] items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold text-white/95 tabular-nums">
                <span className="h-1.5 w-1.5 rounded-full bg-[#30D158]" aria-hidden="true" />
                <span>{formatPersianCount(game.livePlayers)}</span>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.88, rotate: -45 }}
                transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
                onClick={handleRestart}
                aria-label="شروع دوباره"
                className="hud-crystal flex h-[34px] w-[34px] items-center justify-center rounded-full text-white cursor-pointer"
              >
                <RestartIcon size={16} />
              </motion.button>
            </div>
          </div>
        )}

        {/* Non-blocking micro-hint pill */}
        <AnimatePresence>
          {showHint && !hintDismissed && status === 'playing' && game.engineId !== 'custom-html' && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center"
            >
              <span className="hud-crystal rounded-full px-3.5 py-1.5 text-[12px] font-medium text-white/95">
                {game.hint}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Sleek Centered Floating Game Over Card (zero live blur) */}
        <AnimatePresence>
          {status === 'gameover' && (
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
              className="absolute inset-0 z-30 flex items-center justify-center bg-black/52 p-5"
            >
              <div className="glass-static flex w-full max-w-[260px] flex-col items-center rounded-[26px] p-5 text-center text-white">
                <span className="text-[12px] font-medium text-white/70">پایان دور</span>
                <div className="tabular-nums mt-1 text-[40px] font-extrabold leading-none">
                  {toPersianDigits(finalScore)}
                </div>
                <div className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#FF9F0A] tabular-nums">
                  <TrophyIcon size={14} />
                  <span>بهترین: {toPersianDigits(effectiveBest)}</span>
                </div>
                <div className="mt-5 flex w-full flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleRestart}
                    className="liquid-glass-bright h-[42px] w-full rounded-full text-[13px] font-bold text-[#09090B] active:scale-95 transition-transform cursor-pointer"
                  >
                    دوباره
                  </button>
                  <button
                    type="button"
                    onClick={onNextGame}
                    className="glass-static h-[40px] w-full rounded-full text-[13px] font-semibold text-white active:scale-95 transition-transform cursor-pointer"
                  >
                    بازی بعدی
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Non-Game Bottom Chrome Gesture Zone (Social Action Bar + Creator Row) */}
      <div
        onPointerDown={onChromePointerDown}
        onPointerMove={onChromePointerMove}
        onPointerUp={onChromePointerUp}
        onPointerCancel={onChromePointerUp}
        className="flex shrink-0 flex-col touch-pan-x"
      >
      {/* Social Action Bar (Below Frame) */}
      <div className="flex h-[46px] shrink-0 items-center justify-between px-4 text-white/90">
        <div className="flex items-center gap-3.5">
          {/* Like button with spring + 8 confetti dots */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={handleLikeClick}
            aria-label={liked ? 'برداشتن پسند' : 'پسندیدن بازی'}
            className="relative flex items-center gap-1.5 py-1.5 text-[12px] font-semibold tabular-nums will-change-transform cursor-pointer"
          >
            <span className="relative inline-flex items-center justify-center">
              <motion.span
                key={`heart-${liked ? 'on' : 'off'}-${likeBurstKey}`}
                animate={liked ? { scale: [1, 1.38, 0.88, 1] } : { scale: 1 }}
                transition={{ duration: 0.36 }}
                className={liked ? 'text-[#FF375F]' : 'text-white/90'}
              >
                <HeartIcon size={21} filled={liked} />
              </motion.span>
              <AnimatePresence>
                {likeBurstKey > 0 && liked && (
                  <span className="pointer-events-none absolute inset-0" key={`burst-${likeBurstKey}`}>
                    {Array.from({ length: 8 }).map((_, i) => {
                      const angle = (i * Math.PI * 2) / 8;
                      const tx = Math.cos(angle) * 20;
                      const ty = Math.sin(angle) * 20;
                      const color = i % 2 === 0 ? '#FF375F' : '#FF9F0A';
                      return (
                        <motion.span
                          key={i}
                          initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                          animate={{ x: tx, y: ty, opacity: 0, scale: 0.4 }}
                          transition={{ duration: 0.42, ease: 'easeOut' }}
                          className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full will-change-transform"
                          style={{ backgroundColor: color }}
                        />
                      );
                    })}
                  </span>
                )}
              </AnimatePresence>
            </span>
            <span className={liked ? 'text-[#FF375F]' : 'text-white/80'}>{formatPersianCount(likeCount)}</span>
          </motion.button>

          {/* Comment */}
          <button
            type="button"
            onClick={() => onOpenComments(game.id)}
            aria-label="نظرات"
            className="flex items-center gap-1.5 py-1.5 text-[12px] font-semibold text-white/80 tabular-nums active:scale-90 transition-transform will-change-transform cursor-pointer"
          >
            <CommentIcon size={20} className="text-white/90" />
            <span>{toPersianDigits(game.commentsCount)}</span>
          </button>

          {/* Tweak / Remix icon count */}
          <button
            type="button"
            onClick={() => onOpenTweak(game)}
            aria-label="تنظیم و ریمیکس زنده"
            className="flex items-center gap-1.5 py-1.5 text-[12px] font-semibold text-white/80 tabular-nums active:scale-90 transition-transform will-change-transform cursor-pointer"
          >
            <SlidersIcon size={19} className="text-white/90" />
            <span>{toPersianDigits(game.remixes)}</span>
          </button>

          {/* Share */}
          <button
            type="button"
            onClick={() => onOpenShare(game)}
            aria-label="اشتراک‌گذاری بازی"
            className="flex items-center justify-center p-1.5 text-white/90 active:scale-90 transition-transform will-change-transform cursor-pointer"
          >
            <SharePlaneIcon size={20} />
          </button>
        </div>

        {/* Left utility cluster: Previous game (clean, safe!) + Bookmark + Mute */}
        <div className="flex items-center gap-1">
          {showPreviousButton && onPreviousGame && (
            <button
              type="button"
              aria-label="بازی قبلی"
              title="بازی قبلی"
              onClick={() => {
                hapticService.trigger('tap');
                onPreviousGame();
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/[0.08] text-white/90 active:scale-90 transition-transform will-change-transform cursor-pointer"
            >
              <ArrowUpIcon size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleBookmark(game.id)}
            aria-label={bookmarked ? 'حذف از ذخیره‌شده‌ها' : 'ذخیره بازی'}
            className={`flex h-9 w-9 items-center justify-center rounded-full active:scale-90 transition-transform cursor-pointer ${
              bookmarked ? 'text-[#FF9F0A]' : 'text-white/80'
            }`}
          >
            <BookmarkIcon size={19} filled={bookmarked} />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={soundEnabled ? 'قطع صدا' : 'وصل صدا'}
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/80 active:scale-90 transition-transform cursor-pointer"
          >
            <VolumeIcon size={19} muted={!soundEnabled} />
          </button>
        </div>
      </div>

      {/* Creator Row (Spacious, Zero Overlap, Elevated High-Contrast Remix Pill) */}
      <div
        className="flex shrink-0 items-center justify-between gap-3 px-4 pt-1"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 88px)' }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => onOpenCreator(game.creatorHandle)}
              aria-label={`پروفایل ${game.creatorName}`}
              className="block rounded-full cursor-pointer"
            >
              <AvatarArtwork avatarId={game.creatorAvatarId} size={36} />
            </button>
            <button
              type="button"
              onClick={() => onToggleFollow(game.creatorHandle)}
              aria-label={followed ? 'لغو دنبال کردن' : 'دنبال کردن سازنده'}
              className={`absolute -bottom-0.5 -left-0.5 flex h-[17px] w-[17px] items-center justify-center rounded-full border border-black text-[11px] font-bold leading-none transition-colors cursor-pointer ${
                followed ? 'bg-[#30D158] text-black' : 'bg-[#FF375F] text-white'
              }`}
            >
              {followed ? '✓' : '+'}
            </button>
          </div>

          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onOpenCreator(game.creatorHandle)}
              className="flex max-w-full items-center gap-1 text-right cursor-pointer"
            >
              <span className="truncate text-[12.5px] font-bold text-white">
                {normalizeDisplayTitle(game.title)}
              </span>
              {game.creatorVerified && <VerifiedBadge size={13} className="shrink-0" />}
            </button>
            <p className="truncate text-[11px] text-white/58 leading-snug">
              <span dir="ltr">@{game.creatorHandle}</span>
              <span className="mx-1 text-white/30">·</span>
              {game.caption}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenTweak(game)}
          className="shrink-0 self-start rounded-full border border-white/25 bg-white px-3.5 py-1.5 text-[11.5px] font-extrabold text-[#09090B] whitespace-nowrap shadow-sm active:scale-95 transition-transform will-change-transform cursor-pointer"
        >
          ریمیکس
        </button>
      </div>
      </div>
    </div>
  );
});
