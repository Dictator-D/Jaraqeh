import { motion, AnimatePresence } from 'framer-motion';
import type { CreatorProfile, GameItem } from '../types/app';
import { formatPersianCount, toPersianDigits } from '../data/initialData';
import { SPRING_IOS_SHEET, getSpring } from '../constants/motion';
import { CloseIcon, VerifiedBadge } from './Icons';
import { AvatarArtwork, GamePosterArtwork } from './GamePosterArtwork';

interface CreatorModalProps {
  open: boolean;
  creator: CreatorProfile | null;
  games: GameItem[];
  followed: boolean;
  springEnabled: boolean;
  onClose: () => void;
  onToggleFollow: (handle: string) => void;
  onPlayGame: (gameId: string) => void;
}

export function CreatorModal({
  open,
  creator,
  games,
  followed,
  springEnabled,
  onClose,
  onToggleFollow,
  onPlayGame,
}: CreatorModalProps) {
  return (
    <AnimatePresence>
      {open && creator && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 z-40 bg-black/52"
          />
          <motion.div
            role="dialog"
            aria-label={`پروفایل ${creator.displayName}`}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={getSpring(SPRING_IOS_SHEET, springEnabled)}
            className="liquid-glass-sheet absolute inset-x-0 bottom-0 z-50 rounded-t-[32px] px-4 pb-7 pt-2.5"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span dir="ltr" className="text-[14px] font-bold text-white/80">@{creator.handle}</span>
                {creator.verified && <VerifiedBadge size={15} />}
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

            <div className="flex items-center gap-3.5">
              <AvatarArtwork avatarId={creator.avatarId} size={64} />
              <div className="flex-1">
                <div className="flex items-center gap-1 text-[16px] font-extrabold text-white">
                  <span>{creator.displayName}</span>
                  {creator.verified && <VerifiedBadge size={14} />}
                </div>
                <p className="mt-0.5 text-[12px] text-white/65">{creator.bio}</p>
              </div>
            </div>

            <div className="my-4 grid grid-cols-3 gap-2 rounded-[20px] bg-white/[0.06] py-3 text-center">
              <div>
                <div className="tabular-nums text-[15px] font-extrabold text-white">
                  {formatPersianCount(creator.followers + (followed ? 1 : 0))}
                </div>
                <div className="text-[10.5px] text-white/55">دنبال‌کننده</div>
              </div>
              <div>
                <div className="tabular-nums text-[15px] font-extrabold text-white">
                  {formatPersianCount(creator.plays)}
                </div>
                <div className="text-[10.5px] text-white/55">اجرا</div>
              </div>
              <div>
                <div className="tabular-nums text-[15px] font-extrabold text-white">
                  {toPersianDigits(creator.gamesCount)}
                </div>
                <div className="text-[10.5px] text-white/55">بازی</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onToggleFollow(creator.handle)}
              className={`mb-4 h-11 w-full rounded-full text-[13.5px] font-bold transition-colors cursor-pointer ${
                followed ? 'glass-static text-white' : 'liquid-glass-bright text-[#09090B]'
              }`}
            >
              {followed ? 'دنبال شده ✓' : 'دنبال کردن'}
            </button>

            {games.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {games.slice(0, 3).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      onPlayGame(g.id);
                      onClose();
                    }}
                    className="relative aspect-[3/4] overflow-hidden rounded-[16px] border border-white/10 cursor-pointer"
                  >
                    <GamePosterArtwork variant={g.posterVariant} coverImage={g.coverImage} />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-1.5 text-right">
                      <div className="truncate text-[10.5px] font-bold text-white">{g.title}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
