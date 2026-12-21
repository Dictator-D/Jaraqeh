import { useEffect, useRef, useState } from 'react';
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
import { AvatarArtwork } from './GamePosterArtwork';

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

export function FeedGameCard({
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

  // Mount Canvas2D engine once per game id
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

    const engine = createMiniGameEngine(
      game.engineId,
      canvas,
      game.config,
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
    engineRef.current = engine;

    const rect = stage.getBoundingClientRect();
    engine.resize(rect.width || 390, rect.height || 520);
    // Render the first static frame immediately, then defer active rAF loop by 160ms
    // so engine startup and slide compositing never collide on the same frame.
    engine.start();
    engine.pause();
    startDelayActiveRef.current = true;
    const startTimer = window.setTimeout(() => {
      startDelayActiveRef.current = false;
      if (!isPausedRef.current && statusRef.current === 'playing') {
        engine.resume();
      }
    }, 160);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cr = entry.contentRect;
        if (cr.width > 40 && cr.height > 40) {
          engine.resize(cr.width, cr.height);
        }
      }
    });
    ro.observe(stage);

    return () => {
      window.clearTimeout(startTimer);
      startDelayActiveRef.current = false;
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
      if (liveBestRef.current > initialBestRef.current) {
        scoreCallbackRef.current(game.id, liveBestRef.current, false);
      }
    };
  }, [game.id, game.engineId]);

  // Live config mutations (colors/speed/difficulty) without resetting game
  useEffect(() => {
    engineRef.current?.updateConfig(game.config);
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
        className="contain-card relative mx-[10px] min-h-0 flex-1 overflow-hidden rounded-[28px] border border-white/12 bg-[#161618] shadow-[0_18px_40px_rgba(0,0,0,0.5)]"
        data-testid="game-stage"
        data-game-id={game.id}
        data-game-status={status}
      >
        {game.engineId === 'custom-html' && game.customHtml ? (
          <iframe
            title={game.title}
            sandbox="allow-scripts"
            srcDoc={game.customHtml}
            className="h-full w-full border-0 bg-white"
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

        {/* Sleek Centered Floating Game Over Card */}
        <AnimatePresence>
          {status === 'gameover' && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
              className="absolute inset-0 z-30 flex items-center justify-center bg-black/28 p-5"
            >
              <div className="liquid-glass-stage hud-glass flex w-full max-w-[260px] flex-col items-center rounded-[26px] p-5 text-center text-white">
                <span className="text-[12px] font-medium text-white/70">پایان دور</span>
                <div className="tabular-nums mt-1 text-[40px] font-extrabold leading-none">
                  {toPersianDigits(finalScore)}
                </div>
                <div className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#FF9F0A] tabular-nums">
                  <TrophyIcon size={14} />
                  <span>بهترین: {toPersianDigits(effectiveBest)}</span>
                </div>
                <div className="mt-5 flex w-full flex-col gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={handleRestart}
                    className="liquid-glass-bright h-[42px] w-full rounded-full text-[13px] font-bold text-[#09090B] cursor-pointer"
                  >
                    دوباره
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={onNextGame}
                    className="liquid-glass h-[40px] w-full rounded-full text-[13px] font-semibold text-white cursor-pointer"
                  >
                    بازی بعدی
                  </motion.button>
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
      <div className="flex h-[44px] shrink-0 items-center justify-between px-4 text-white/90">
        <div className="flex items-center gap-3.5">
          {/* Like button with spring + 8 confetti dots */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={handleLikeClick}
            aria-label={liked ? 'برداشتن پسند' : 'پسندیدن بازی'}
            className="relative flex items-center gap-1.5 py-1.5 text-[12px] font-semibold tabular-nums cursor-pointer"
          >
            <span className="relative inline-flex items-center justify-center">
              <motion.span
                key={`heart-${liked ? 'on' : 'off'}-${likeBurstKey}`}
                animate={liked ? { scale: [1, 1.38, 0.88, 1] } : { scale: 1 }}
                transition={{ duration: 0.38 }}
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
                          transition={{ duration: 0.48, ease: 'easeOut' }}
                          className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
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
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => onOpenComments(game.id)}
            aria-label="نظرات"
            className="flex items-center gap-1.5 py-1.5 text-[12px] font-semibold text-white/80 tabular-nums will-change-transform cursor-pointer"
          >
            <CommentIcon size={20} className="text-white/90" />
            <span>{toPersianDigits(game.commentsCount)}</span>
          </motion.button>

          {/* Tweak / Remix */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => onOpenTweak(game)}
            aria-label="تنظیم و ریمیکس زنده"
            className="flex items-center gap-1.5 py-1.5 text-[12px] font-semibold text-white/80 tabular-nums will-change-transform cursor-pointer"
          >
            <SlidersIcon size={19} className="text-white/90" />
            <span>{toPersianDigits(game.remixes)}</span>
          </motion.button>

          {/* Share */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => onOpenShare(game)}
            aria-label="اشتراک‌گذاری بازی"
            className="flex items-center justify-center p-1.5 text-white/90 will-change-transform cursor-pointer"
          >
            <SharePlaneIcon size={20} />
          </motion.button>
        </div>

        <div className="flex items-center gap-1.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={() => onToggleBookmark(game.id)}
            aria-label={bookmarked ? 'حذف از ذخیره‌شده‌ها' : 'ذخیره بازی'}
            className={`flex h-9 w-9 items-center justify-center rounded-full cursor-pointer ${
              bookmarked ? 'text-[#FF9F0A]' : 'text-white/80'
            }`}
          >
            <BookmarkIcon size={19} filled={bookmarked} />
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={onToggleMute}
            aria-label={soundEnabled ? 'قطع صدا' : 'وصل صدا'}
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/80 cursor-pointer"
          >
            <VolumeIcon size={19} muted={!soundEnabled} />
          </motion.button>
        </div>
      </div>

      {/* Creator Row (Clear above Floating Dock + safe area) */}
      <div
        className="flex shrink-0 items-center justify-between gap-3 px-4 pt-0.5"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 90px)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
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

          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpenCreator(game.creatorHandle)}
              className="flex items-center gap-1 text-right cursor-pointer"
            >
              <span dir="ltr" className="text-[12.5px] font-bold text-white truncate">
                @{game.creatorHandle}
              </span>
              {game.creatorVerified && <VerifiedBadge size={14} />}
              <span className="text-white/35">·</span>
              <span className="text-[12px] font-semibold text-white/85 truncate">{game.title}</span>
            </button>
            <p className="truncate text-[11.5px] text-white/60 leading-snug">{game.caption}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <AnimatePresence>
            {showPreviousButton && onPreviousGame && (
              <motion.button
                key="prev-game-btn"
                type="button"
                aria-label="بازی قبلی"
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.6, opacity: 0 }}
                whileTap={{ scale: 0.88 }}
                transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
                onClick={() => {
                  hapticService.trigger('tap');
                  onPreviousGame();
                }}
                className="liquid-glass flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full text-white cursor-pointer"
              >
                <ArrowUpIcon size={16} />
              </motion.button>
            )}
          </AnimatePresence>

          <motion.button
            type="button"
            whileTap={{ scale: 0.93 }}
            onClick={() => onOpenTweak(game)}
            className="liquid-glass shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold text-white/95 whitespace-nowrap tabular-nums cursor-pointer"
          >
            ریمیکس · {toPersianDigits(game.remixes)}
          </motion.button>
        </div>
      </div>
      </div>
    </div>
  );
}
