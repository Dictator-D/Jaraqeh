import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { GameItem, UserProfile } from '../types/app';
import { QUICK_FRIENDS, copyTextSafe } from '../data/initialData';
import { SPRING_IOS_SHEET, SPRING_TACTILE_TAP, getSpring } from '../constants/motion';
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

export function ShareSheet({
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

  const shareCode = mode === 'game' && game ? game.challengeCode : 'JRQ-PRO';
  const shareUrl =
    mode === 'game' && game
      ? `https://jaraqeh.app/g/${game.challengeCode.toLowerCase()}`
      : `https://jaraqeh.app/@${profile?.handle ?? 'player_jaraqeh'}`;
  const shareText =
    mode === 'game' && game
      ? `بیا توی جرقه بازی «${game.title}» رو با من بزن! کد چالش: ${game.challengeCode}\n${shareUrl}`
      : `پروفایل من توی جرقه (@${profile?.handle ?? 'player_jaraqeh'})\n${shareUrl}`;

  const handleSendFriend = (friendId: string, name: string) => {
    if (sentIds.includes(friendId)) return;
    setSentIds((prev) => [...prev, friendId]);
    soundService.playCopy();
    onToast(`برای ${name} ارسال شد!`);
  };

  const handleCopyLink = async () => {
    await copyTextSafe(shareUrl);
    setCopiedLink(true);
    soundService.playCopy();
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyCode = async () => {
    await copyTextSafe(shareCode);
    setCopiedCode(true);
    soundService.playCopy();
    onToast(`کد ${shareCode} کپی شد`);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleSocial = async (platform: string) => {
    await copyTextSafe(shareText);
    soundService.playCopy();
    onToast(`متن اشتراک برای ${platform} کپی شد`);
  };

  const socials = [
    { id: 'tg', name: 'تلگرام', bg: '#229ED9', icon: <TelegramIcon size={21} /> },
    { id: 'wa', name: 'واتساپ', bg: '#25D366', icon: <WhatsAppIcon size={22} /> },
    { id: 'ig', name: 'اینستاگرام', bg: 'linear-gradient(135deg, #F58529 0%, #DD2A7B 55%, #8134AF 100%)', icon: <InstagramIcon size={21} /> },
    { id: 'sms', name: 'پیامک', bg: '#30D158', icon: <SmsBubbleIcon size={20} /> },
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
            className="absolute inset-0 z-40 bg-black/48"
          />
          <motion.div
            role="dialog"
            aria-label="اشتراک‌گذاری"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={getSpring(SPRING_IOS_SHEET, springEnabled)}
            className="liquid-glass-sheet absolute inset-x-0 bottom-0 z-50 rounded-t-[32px] px-4 pb-7 pt-2.5"
          >
            {/* Drag Handle */}
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />

            {/* Header */}
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[17px] font-extrabold text-white">اشتراک‌گذاری</h2>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={onClose}
                aria-label="بستن"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/85 cursor-pointer"
              >
                <CloseIcon size={17} />
              </motion.button>
            </div>

            {/* Preview Card */}
            <div className="glass-static mb-4 flex items-center gap-3 rounded-[20px] p-2.5">
              {mode === 'game' && game ? (
                <>
                  <div className="h-14 w-11 shrink-0 overflow-hidden rounded-xl border border-white/10">
                    <GamePosterArtwork variant={game.posterVariant} />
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

            {/* Quick Send to Friends */}
            <div className="mb-2 text-[12px] font-semibold text-white/65">ارسال سریع به دوستان</div>
            <div className="no-scrollbar mb-5 flex items-start gap-3 overflow-x-auto pb-1">
              {QUICK_FRIENDS.map((f) => {
                const sent = sentIds.includes(f.id);
                return (
                  <motion.button
                    key={f.id}
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    animate={sent ? { scale: [1, 1.12, 1] } : { scale: 1 }}
                    transition={{
                      type: 'tween',
                      duration: 0.32,
                      times: [0, 0.45, 1],
                      ease: 'easeOut',
                    }}
                    onClick={() => handleSendFriend(f.id, f.displayName)}
                    className="flex w-[62px] shrink-0 flex-col items-center gap-1.5 cursor-pointer"
                  >
                    <div className={`relative rounded-full p-0.5 ${sent ? 'ring-2 ring-[#30D158]' : ''}`}>
                      <AvatarArtwork avatarId={f.avatarId} size={48} />
                      {sent && (
                        <span className="absolute -bottom-0.5 -left-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#30D158] text-black">
                          <CheckIcon size={12} />
                        </span>
                      )}
                    </div>
                    <span
                      className={`truncate max-w-full text-[11px] font-semibold flex items-center gap-0.5 ${
                        sent ? 'text-[#30D158]' : 'text-white/85'
                      }`}
                    >
                      {sent ? 'ارسال شد ✓' : f.displayName}
                      {!sent && f.verified && <VerifiedBadge size={11} />}
                    </span>
                  </motion.button>
                );
              })}
            </div>

            {/* Social Networks */}
            <div className="mb-2 text-[12px] font-semibold text-white/65">شبکه‌های اجتماعی</div>
            <div className="mb-5 grid grid-cols-4 gap-2">
              {socials.map((s) => (
                <motion.button
                  key={s.id}
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  onClick={() => void handleSocial(s.name)}
                  className="flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <span
                    className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.4),0_8px_18px_rgba(0,0,0,0.4)]"
                    style={{ background: s.bg }}
                  >
                    {s.icon}
                  </span>
                  <span className="text-[11px] font-medium text-white/75">{s.name}</span>
                </motion.button>
              ))}
            </div>

            {/* Bottom Action Pills */}
            <div className="flex gap-2.5">
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => void handleCopyLink()}
                className={`relative flex h-[46px] flex-1 items-center justify-center gap-2 overflow-hidden rounded-full text-[13px] font-bold transition-colors cursor-pointer ${
                  copiedLink ? 'bg-[#30D158] text-black' : 'liquid-glass-bright text-[#09090B]'
                }`}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {copiedLink ? (
                    <motion.span
                      key="copied"
                      initial={{ scale: 0.7, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.7, opacity: 0 }}
                      className="inline-flex items-center gap-1.5"
                    >
                      <CheckIcon size={17} />
                      کپی شد!
                    </motion.span>
                  ) : (
                    <motion.span
                      key="copy"
                      initial={{ scale: 0.85, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.85, opacity: 0 }}
                      className="inline-flex items-center gap-1.5"
                    >
                      <LinkIcon size={17} />
                      کپی لینک
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => void handleCopyCode()}
                className={`liquid-glass flex h-[46px] flex-1 items-center justify-center gap-1.5 rounded-full text-[12px] font-bold cursor-pointer ${
                  copiedCode ? 'text-[#30D158]' : 'text-white'
                }`}
              >
                {copiedCode ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
                <span dir="ltr" className="tabular-nums">
                  {copiedCode ? 'کپی شد!' : shareCode}
                </span>
              </motion.button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
