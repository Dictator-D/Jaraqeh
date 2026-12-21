import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { CommentItem } from '../types/app';
import { toPersianDigits } from '../data/initialData';
import { SPRING_IOS_SHEET, getSpring } from '../constants/motion';
import { soundService } from '../services/soundService';
import { hapticService } from '../services/hapticService';
import { perfMonitor } from '../services/perfMonitor';
import { useVisualViewportInset } from '../hooks/useVisualViewportInset';
import { CloseIcon, HeartIcon, SendIcon, VerifiedBadge } from './Icons';
import { AvatarArtwork } from './GamePosterArtwork';

interface CommentsSheetProps {
  open: boolean;
  gameTitle: string;
  comments: CommentItem[];
  springEnabled: boolean;
  onClose: () => void;
  onSubmitComment: (text: string) => void;
  onToggleCommentLike: (commentId: string) => void;
}

function CommentRow({
  comment,
  isFresh,
  springEnabled,
  onToggleLike,
}: {
  comment: CommentItem;
  isFresh: boolean;
  springEnabled: boolean;
  onToggleLike: (id: string) => void;
}) {
  const [burstKey, setBurstKey] = useState(0);
  const [prevLiked, setPrevLiked] = useState(Boolean(comment.likedByMe));
  const [tickDir, setTickDir] = useState(1);

  const handleLike = () => {
    const nextLiked = !comment.likedByMe;
    setTickDir(nextLiked ? 1 : -1);
    setPrevLiked(nextLiked);
    if (nextLiked) {
      setBurstKey((k) => k + 1);
      hapticService.trigger('pop');
    } else {
      hapticService.trigger('tap');
    }
    onToggleLike(comment.id);
  };

  return (
    <motion.div
      layout
      initial={springEnabled ? { opacity: 0, y: 72, scale: 0.86 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92 }}
      transition={
        springEnabled
          ? { type: 'spring', stiffness: 360, damping: 24, mass: 0.9 }
          : { duration: 0.14 }
      }
      className={`contain-card relative flex items-start gap-2.5 overflow-hidden rounded-[18px] p-2 transition-colors ${
        isFresh ? 'comment-shimmer bg-white/[0.08]' : ''
      }`}
    >
      <AvatarArtwork avatarId={comment.avatarId} size={34} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1 text-[12px]">
          <span dir="ltr" className="font-bold text-white">@{comment.handle}</span>
          {comment.verified && <VerifiedBadge size={12} />}
          <span className="text-white/40">·</span>
          <span className="text-[10.5px] text-white/45">{comment.timeAgo}</span>
          <AnimatePresence>
            {isFresh && (
              <motion.span
                initial={{ opacity: 0, scale: 0.75 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.22 }}
                className="mr-1 rounded-full bg-[#30D158]/20 px-2 py-0.5 text-[10px] font-bold text-[#30D158]"
              >
                ارسال شد
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <p className="mt-0.5 text-[13px] leading-relaxed text-white/88">{comment.text}</p>
      </div>

      {/* Per-Comment Like Button with Elastic Heart Pop, 6-Dot Radial Burst & Odometer Counter */}
      <button
        type="button"
        onClick={handleLike}
        aria-label={comment.likedByMe ? 'برداشتن پسند نظر' : 'پسندیدن نظر'}
        className={`relative flex min-h-[36px] min-w-[36px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] tabular-nums cursor-pointer ${
          comment.likedByMe ? 'text-[#FF375F]' : 'text-white/50'
        }`}
      >
        <span className="relative inline-flex items-center justify-center">
          <motion.span
            key={`clike-${comment.likedByMe ? 'on' : 'off'}-${burstKey}`}
            animate={
              comment.likedByMe && burstKey > 0 && springEnabled
                ? { scale: [1, 1.52, 0.82, 1.12, 1] }
                : { scale: 1 }
            }
            transition={{
              type: 'tween',
              duration: 0.42,
              times: [0, 0.28, 0.56, 0.8, 1],
              ease: [0.22, 1, 0.36, 1],
            }}
            className="inline-flex"
          >
            <HeartIcon size={15} filled={Boolean(comment.likedByMe)} />
          </motion.span>

          {/* 6 matte radial burst dots */}
          <AnimatePresence>
            {burstKey > 0 && comment.likedByMe && prevLiked && (
              <span key={`cburst-${burstKey}`} className="pointer-events-none absolute inset-0">
                {Array.from({ length: 6 }).map((_, i) => {
                  const angle = (i * Math.PI * 2) / 6;
                  const tx = Math.cos(angle) * 22;
                  const ty = Math.sin(angle) * 22;
                  const color = i % 2 === 0 ? '#FF375F' : '#FF9F0A';
                  return (
                    <motion.span
                      key={i}
                      initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                      animate={{ x: tx, y: ty, opacity: 0, scale: 0.35 }}
                      transition={{ duration: 0.38, ease: 'easeOut' }}
                      className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                  );
                })}
              </span>
            )}
          </AnimatePresence>
        </span>

        {/* Odometer vertical like counter */}
        <span className="relative flex h-[13px] min-w-[16px] items-center justify-center overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={comment.likes}
              initial={{ y: tickDir >= 0 ? 10 : -10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: tickDir >= 0 ? -10 : 10, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="leading-none"
            >
              {toPersianDigits(comment.likes)}
            </motion.span>
          </AnimatePresence>
        </span>
      </button>
    </motion.div>
  );
}

export function CommentsSheet({
  open,
  gameTitle,
  comments,
  springEnabled,
  onClose,
  onSubmitComment,
  onToggleCommentLike,
}: CommentsSheetProps) {
  const [text, setText] = useState('');
  const [launchKey, setLaunchKey] = useState(0);
  const [justPostedId, setJustPostedId] = useState<string | null>(null);
  const [prevTopId, setPrevTopId] = useState<string | null>(comments[0]?.id ?? null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const keyboardInset = useVisualViewportInset(open);

  useEffect(() => {
    if (open) {
      perfMonitor.setActiveContext('comments', 'شیت کامنت');
    }
  }, [open]);

  // Detect newly inserted top comment to trigger landing shimmer, scroll top & fading micro-pill
  useEffect(() => {
    const top = comments[0]?.id ?? null;
    if (top && prevTopId !== top && launchKey > 0) {
      setJustPostedId(top);
      listRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      const t = window.setTimeout(() => {
        setJustPostedId((curr) => (curr === top ? null : curr));
      }, 1600);
      setPrevTopId(top);
      return () => window.clearTimeout(t);
    }
    setPrevTopId(top);
  }, [comments, prevTopId, launchKey]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    setLaunchKey((k) => k + 1);
    soundService.playCommentPop();
    onSubmitComment(clean);
    setText('');
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 z-40 bg-black/50"
          />
          <motion.div
            role="dialog"
            aria-label="نظرات"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={getSpring(SPRING_IOS_SHEET, springEnabled)}
            className="liquid-glass-sheet absolute inset-x-0 bottom-0 z-50 flex max-h-[76%] flex-col rounded-t-[32px] px-4 pb-5 pt-2.5"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-[16px] font-extrabold text-white">نظرات</h2>
                <span className="text-[11px] text-white/55">{gameTitle}</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer"
              >
                <CloseIcon size={17} />
              </button>
            </div>

            <div ref={listRef} className="no-scrollbar flex-1 space-y-2.5 overflow-y-auto pb-3">
              {comments.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-white/50">اولین نفری باش که نظر میده!</p>
              ) : (
                <AnimatePresence initial={false}>
                  {comments.map((c) => (
                    <CommentRow
                      key={c.id}
                      comment={c}
                      isFresh={justPostedId === c.id}
                      springEnabled={springEnabled}
                      onToggleLike={onToggleCommentLike}
                    />
                  ))}
                </AnimatePresence>
              )}
            </div>

            <form
              onSubmit={handleSend}
              className="mt-2 flex items-center gap-2 border-t border-white/[0.08] pt-3"
              style={{
                transform: keyboardInset > 0 ? `translate3d(0, -${keyboardInset}px, 0)` : undefined,
                transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="نظرت رو بنویس..."
                className="h-11 flex-1 rounded-full bg-white/10 px-4 text-[13px] text-white placeholder:text-white/45 focus:outline-none"
              />
              <motion.button
                key={`send-btn-${launchKey}`}
                type="submit"
                aria-label="ارسال نظر"
                whileTap={{ scale: 0.88 }}
                animate={
                  launchKey > 0 && springEnabled
                    ? { x: [0, -14, 5, 0], scale: [1, 0.78, 1.18, 1], rotate: [0, -12, 4, 0] }
                    : { x: 0, scale: 1, rotate: 0 }
                }
                transition={{
                  type: 'tween',
                  duration: 0.46,
                  times: [0, 0.24, 0.62, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="liquid-glass-bright flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#09090B] cursor-pointer"
              >
                <SendIcon size={17} />
              </motion.button>
            </form>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
