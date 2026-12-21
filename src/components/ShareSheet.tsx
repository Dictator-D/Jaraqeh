import { memo, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { GameItem, UserProfile } from '../types/app';
import { QUICK_FRIENDS, copyTextSafe } from '../data/initialData';
import { soundService } from '../services/soundService';
import {
  CheckIcon,
  CloseIcon,
  CopyIcon,
  InstagramIcon,
  LinkIcon,
  SmsBubbleIcon,
  TelegramIcon,
  VerifiedBadge,
  WhatsAppIcon,
} from './Icons';
import { AvatarArtwork, GamePosterArtwork } from './GamePosterArtwork';

interface ShareSheetProps {
  open: boolean;
  game: GameItem | null;
  profile: UserProfile | null;
  mode: 'game' | 'profile';
  springEnabled: boolean;
  onClose: () => void;
  onToast: (message: string) => void;
}

const SOCIALS = [
  { id: 'tg', name: 'تلگرام', bg: '#229ED9', icon: <TelegramIcon size={21} /> },
  { id: 'wa', name: 'واتساپ', bg: '#25D366', icon: <WhatsAppIcon size={22} /> },
  { id: 'ig', name: 'اینستاگرام', bg: 'linear-gradient(135deg, #F58529 0%, #DD2A7B 55%, #8134AF 100%)', icon: <InstagramIcon size={21} /> },
  { id: 'sms', name: 'پیامک', bg: '#30D158', icon: <SmsBubbleIcon size={20} /> },
] as const;

export const ShareSheet = memo(function ShareSheet({
  open,
  game,
  profile,
  mode,
  springEnabled,
  onClose,
  onToast,
}: ShareSheetProps) {
  const [sentIds, setSentIds] = useState<string[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [hasMounted, setHasMounted] = useState(open);

  // Lazy Keep-Alive pre-warm: mount shell once on idle so every tap opens with zero mount spike
  useEffect(() => {
    if (open && !hasMounted) {
      setHasMounted(true);
      return;
    }
    if (hasMounted || typeof window === 'undefined') return;
    let idleId: number | null = null;
    let timerId: number | null = null;
    const warm = () => setHasMounted(true);
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(warm, { timeout: 1600 });
    } else {
      timerId = window.setTimeout(warm, 320);
    }
    return () => {
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [open, hasMounted]);

  if (!hasMounted) return null;

  const shareCode = mode === 'game' && game ? game.challengeCode : 'JRQ-PRO';
  const shareUrl =
    mode === 'game' && game
      ? `https://dictator-d.github.io/Jaraqeh/?game=${encodeURIComponent(game.challengeCode.toLowerCase())}`
      : `https://dictator-d.github.io/Jaraqeh/?u=${encodeURIComponent(profile?.handle ?? 'player_jaraqeh')}`;
  const shareText =
    mode === 'game' && game
      ? `بیا توی جرقه بازی «${game.title}» رو با من بزن! کد چالش: ${game.challengeCode}\n${shareUrl}`
      : `پروفایل من توی جرقه (@${profile?.handle ?? 'player_jaraqeh'})\n${shareUrl}`;

  // Clean toggle: first tap selects/sends, second tap cleanly unselects
  const handleToggleFriend = (friendId: string, name: string) => {
    setSentIds((prev) => {
      const exists = prev.includes(friendId);
      if (exists) {
        soundService.playTick();
        return prev.filter((id) => id !== friendId);
      }
      soundService.playCopy();
      onToast(`برای ${name} ارسال شد`);
      return [...prev, friendId];
    });
  };

  const handleCopyLink = async () => {
    await copyTextSafe(shareUrl);
    setCopiedLink(true);
    soundService.playCopy();
    onToast('لینک کپی شد');
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleCopyCode = async () => {
    await copyTextSafe(shareCode);
    setCopiedCode(true);
    soundService.playCopy();
    onToast(`کد ${shareCode} کپی شد`);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleSocial = async (platform: string) => {
    await copyTextSafe(shareText);
    soundService.playCopy();
    onToast(`متن اشتراک برای ${platform} کپی شد`);
  };

  const sheetTransitionClass = springEnabled ? '' : 'sheet-instant';

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden={!open}
        data-sheet-open={open ? 'true' : 'false'}
        className={`sheet-backdrop ${sheetTransitionClass}`}
      />
      <div
        role="dialog"
        aria-label="اشتراک‌گذاری"
        aria-hidden={!open}
        data-sheet-open={open ? 'true' : 'false'}
        className={`liquid-glass-sheet sheet-panel ${sheetTransitionClass} rounded-t-[32px] px-4 pb-7 pt-2.5`}
      >
        {/* Drag Handle */}
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />

        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[17px] font-extrabold text-white">اشتراک‌گذاری</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/85 will-change-transform cursor-pointer active:scale-90 transition-transform"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        {/* Preview Card */}
        <div className="glass-static mb-4 flex items-center gap-3 rounded-[20px] p-2.5">
          {mode === 'game' && game ? (
            <>
              <div className="h-14 w-11 shrink-0 overflow-hidden rounded-xl border border-white/10">
                <GamePosterArtwork variant={game.posterVariant} coverImage={game.coverImage} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-bold text-white">{game.title}</div>
                <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-white/65">
                  <span dir="ltr">@{game.creatorHandle}</span>
                  {game.creatorVerified && <VerifiedBadge size={13} />}
                  <span>·</span>
                  <span>{game.category}</span>
                </div>
              </div>
            </>
          ) : (
            <>
              <AvatarArtwork avatarId={profile?.avatarId ?? 4} size={46} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 text-[14px] font-bold text-white">
                  <span>{profile?.displayName}</span>
                  {profile?.verified && <VerifiedBadge size={13} />}
                </div>
                <div dir="ltr" className="text-right text-[11.5px] text-white/60">
                  @{profile?.handle}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Quick Send to Friends — generous py-3 (12px top/bottom) so green ring is NEVER clipped */}
        <div className="mb-1 text-[12px] font-semibold text-white/65">ارسال سریع به دوستان</div>
        <div className="no-scrollbar mb-3 flex items-start gap-3 overflow-x-auto px-1 py-3">
          {QUICK_FRIENDS.map((f) => {
            const sent = sentIds.includes(f.id);
            return (
              <motion.button
                key={f.id}
                type="button"
                whileTap={{ scale: 0.9 }}
                animate={sent ? { scale: [1, 1.09, 1] } : { scale: 1 }}
                transition={{
                  type: 'tween',
                  duration: 0.24,
                  times: [0, 0.45, 1],
                  ease: 'easeOut',
                }}
                onClick={() => handleToggleFriend(f.id, f.displayName)}
                aria-pressed={sent}
                className="flex w-[64px] shrink-0 flex-col items-center gap-2 will-change-transform cursor-pointer"
              >
                <div
                  className={`relative rounded-full p-[3px] transition-colors ${
                    sent ? 'ring-2 ring-[#30D158]' : 'ring-1 ring-white/10'
                  }`}
                >
                  <AvatarArtwork avatarId={f.avatarId} size={48} />
                  <AnimatePresence>
                    {sent && (
                      <motion.span
                        key="sent-badge"
                        initial={{ scale: 0.5, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.5, opacity: 0 }}
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute -bottom-0.5 -left-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#121216] bg-[#30D158] text-black will-change-transform"
                      >
                        <CheckIcon size={11} />
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>
                <span
                  className={`truncate max-w-full text-[11px] font-semibold flex items-center gap-0.5 ${
                    sent ? 'text-[#30D158]' : 'text-white/85'
                  }`}
                >
                  {sent ? 'ارسال شد' : f.displayName}
                  {!sent && f.verified && <VerifiedBadge size={11} />}
                </span>
              </motion.button>
            );
          })}
        </div>

        {/* Social Networks */}
        <div className="mb-2 text-[12px] font-semibold text-white/65">شبکه‌های اجتماعی</div>
        <div className="mb-5 grid grid-cols-4 gap-2">
          {SOCIALS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => void handleSocial(s.name)}
              className="flex flex-col items-center gap-1.5 will-change-transform cursor-pointer active:scale-90 transition-transform duration-150"
            >
              <span
                className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.4),0_8px_18px_rgba(0,0,0,0.4)]"
                style={{ background: s.bg }}
              >
                {s.icon}
              </span>
              <span className="text-[11px] font-medium text-white/75">{s.name}</span>
            </button>
          ))}
        </div>

        {/* Bottom Action Pills with smooth GPU icon-to-check transitions */}
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className={`relative flex h-[46px] flex-1 items-center justify-center gap-2 overflow-hidden rounded-full text-[13px] font-bold will-change-transform cursor-pointer active:scale-95 transition-transform duration-150 ${
              copiedLink ? 'bg-[#30D158] text-[#051409]' : 'liquid-glass-bright text-[#09090B]'
            }`}
          >
            <AnimatePresence mode="sync" initial={false}>
              {copiedLink ? (
                <motion.span
                  key="copied"
                  initial={{ scale: 0.72, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.72, opacity: 0 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute inset-0 inline-flex items-center justify-center gap-1.5 will-change-transform"
                >
                  <CheckIcon size={17} />
                  کپی شد
                </motion.span>
              ) : (
                <motion.span
                  key="copy"
                  initial={{ scale: 0.88, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.88, opacity: 0 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute inset-0 inline-flex items-center justify-center gap-1.5 will-change-transform"
                >
                  <LinkIcon size={17} />
                  کپی لینک
                </motion.span>
              )}
            </AnimatePresence>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className={`glass-static relative flex h-[46px] flex-1 items-center justify-center gap-1.5 overflow-hidden rounded-full text-[12px] font-bold will-change-transform cursor-pointer active:scale-95 transition-transform duration-150 ${
              copiedCode ? 'text-[#30D158]' : 'text-white'
            }`}
          >
            <AnimatePresence mode="sync" initial={false}>
              {copiedCode ? (
                <motion.span
                  key="code-copied"
                  initial={{ scale: 0.76, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.76, opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="absolute inset-0 inline-flex items-center justify-center gap-1.5 will-change-transform"
                >
                  <CheckIcon size={15} />
                  کد کپی شد
                </motion.span>
              ) : (
                <motion.span
                  key="code-idle"
                  initial={{ scale: 0.88, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.88, opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="absolute inset-0 inline-flex items-center justify-center gap-1.5 will-change-transform"
                >
                  <CopyIcon size={15} />
                  <span dir="ltr" className="tabular-nums">
                    {shareCode}
                  </span>
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        </div>
      </div>
    </>
  );
});
