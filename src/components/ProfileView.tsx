import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { DraftItem, GameItem, HistoryEntry, UserProfile } from '../types/app';
import { AVATAR_STYLES, formatPersianCount, toPersianDigits } from '../data/initialData';
import { SPRING_LIQUID_PILL, SPRING_TACTILE_TAP, getSpring } from '../constants/motion';
import {
  BookmarkIcon,
  ClockIcon,
  CoinIcon,
  DraftsIcon,
  FlameIcon,
  GearIcon,
  HeartIcon,
  PencilIcon,
  SharePlaneIcon,
  TrophyIcon,
  VerifiedBadge,
} from './Icons';
import { AvatarArtwork, GamePosterArtwork } from './GamePosterArtwork';

interface ProfileViewProps {
  user: UserProfile;
  games: GameItem[];
  drafts: DraftItem[];
  likedIds: string[];
  bookmarkedIds: string[];
  history: HistoryEntry[];
  bestScores: Record<string, number>;
  unclaimedQuests: number;
  springEnabled: boolean;
  isTabActive?: boolean;
  onUpdateUser: (patch: Partial<UserProfile>) => void;
  onOpenSettings: () => void;
  onShareProfile: () => void;
  onOpenQuests: () => void;
  onOpenHistory: () => void;
  onPlayGame: (gameId: string) => void;
  onOpenCreate?: () => void;
  onGoToFeed?: () => void;
}

type ProfileTab = 'created' | 'liked' | 'saved' | 'history';

export const ProfileView = memo(function ProfileView({
  user,
  games,
  drafts,
  likedIds,
  bookmarkedIds,
  history,
  bestScores,
  unclaimedQuests,
  springEnabled,
  isTabActive: _isTabActive = true,
  onUpdateUser,
  onOpenSettings,
  onShareProfile,
  onOpenQuests,
  onOpenHistory,
  onPlayGame,
  onOpenCreate,
  onGoToFeed,
}: ProfileViewProps) {
  const [tab, setTab] = useState<ProfileTab>('created');
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio);
  const [avatarPicker, setAvatarPicker] = useState(false);

  // GPU-only coin increment micro-animation (zero layout thrash)
  const prevCoinsRef = useRef(user.coins);
  const [coinDelta, setCoinDelta] = useState<{ amount: number; key: number } | null>(null);
  const [displayCoins, setDisplayCoins] = useState(user.coins);

  useEffect(() => {
    const prev = prevCoinsRef.current;
    if (user.coins > prev) {
      const diff = user.coins - prev;
      setCoinDelta({ amount: diff, key: Date.now() });
      const start = prev;
      const target = user.coins;
      const startTs = performance.now();
      const duration = 360;
      let raf = 0;
      const step = (now: number) => {
        const p = Math.min(1, (now - startTs) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        setDisplayCoins(Math.round(start + (target - start) * eased));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
      const timer = window.setTimeout(() => setCoinDelta(null), 900);
      prevCoinsRef.current = user.coins;
      return () => {
        cancelAnimationFrame(raf);
        window.clearTimeout(timer);
      };
    }
    prevCoinsRef.current = user.coins;
    setDisplayCoins(user.coins);
  }, [user.coins]);

  const totalBestScore = useMemo(
    () => Object.values(bestScores).reduce((sum, v) => sum + v, 0),
    [bestScores]
  );

  const likedGames = useMemo(
    () => games.filter((g) => likedIds.includes(g.id)),
    [games, likedIds]
  );

  const savedGames = useMemo(
    () => games.filter((g) => bookmarkedIds.includes(g.id)),
    [games, bookmarkedIds]
  );

  const handleSaveEdit = () => {
    if (!displayName.trim()) return;
    onUpdateUser({ displayName: displayName.trim(), bio: bio.trim() });
    setEditing(false);
  };

  const tabItems: Array<{ id: ProfileTab; label: string }> = [
    { id: 'created', label: 'ساخته‌ها' },
    { id: 'liked', label: 'لایک‌ها' },
    { id: 'saved', label: 'ذخیره' },
    { id: 'history', label: 'تاریخچه' },
  ];

  return (
    <div className="no-scrollbar h-full overflow-y-auto bg-black px-4 pb-[118px] pt-3">
      {/* Top Bar: Single Verified Badge on handle | Coins + Streak + Settings */}
      <div className="mb-6 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span dir="ltr" className="truncate text-[16px] font-extrabold text-[#F5F5F7]">
            @{user.handle}
          </span>
          {user.verified && <VerifiedBadge size={16} />}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <motion.span
            key={coinDelta?.key ?? 'coins-idle'}
            animate={coinDelta ? { scale: [1, 1.18, 0.96, 1] } : { scale: 1 }}
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
            className="glass-static relative inline-flex h-[30px] items-center gap-1 rounded-full px-2.5 text-[11px] font-bold text-[#FF9F0A] tabular-nums will-change-transform"
          >
            <CoinIcon size={12} />
            {toPersianDigits(displayCoins.toLocaleString('en-US'))}
            <AnimatePresence>
              {coinDelta && (
                <motion.span
                  key={`delta-${coinDelta.key}`}
                  initial={{ opacity: 0, y: 4, scale: 0.85 }}
                  animate={{ opacity: 1, y: -18, scale: 1 }}
                  exit={{ opacity: 0, y: -26, scale: 0.9 }}
                  transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 rounded-full bg-[#FF9F0A] px-1.5 py-0.5 text-[9.5px] font-extrabold text-black whitespace-nowrap will-change-transform"
                >
                  +{toPersianDigits(coinDelta.amount)}
                </motion.span>
              )}
            </AnimatePresence>
          </motion.span>
          <span className="glass-static inline-flex h-[30px] items-center gap-1 rounded-full px-2.5 text-[11px] font-bold text-[#FF375F] tabular-nums">
            <FlameIcon size={12} />
            {toPersianDigits(user.streakDays)} روز
          </span>
          <motion.button
            type="button"
            whileTap={{ scale: 0.9, rotate: 28 }}
            transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
            onClick={onOpenSettings}
            aria-label="تنظیمات"
            className="glass-static flex h-[32px] w-[32px] items-center justify-center rounded-full text-white cursor-pointer"
          >
            <GearIcon size={17} />
          </motion.button>
        </div>
      </div>

      {/* Airy Centered Editorial Hero Identity (Zero box clutter, zero duplicate checkmark) */}
      <div className="flex flex-col items-center text-center">
        <button
          type="button"
          onClick={() => setAvatarPicker((v) => !v)}
          aria-label="تغییر آواتار"
          className="relative rounded-full cursor-pointer"
        >
          <AvatarArtwork avatarId={user.avatarId} size={78} className="ring-1 ring-white/15" />
          <span className="absolute -bottom-0.5 -left-0.5 flex h-[24px] w-[24px] items-center justify-center rounded-full border border-white/20 bg-[#18181C]/95 text-white shadow-md">
            <PencilIcon size={12} />
          </span>
        </button>

        {/* Display Name WITHOUT duplicate checkmark */}
        <h1 className="mt-3 text-[18px] font-extrabold text-[#F5F5F7]">{user.displayName}</h1>
        <p className="mt-1 line-clamp-2 max-w-[300px] text-[12.5px] leading-relaxed text-[#8E8E98]">
          {user.bio}
        </p>

        {/* Clean Horizontal Stats Row with hairline dividers */}
        <div className="mt-4 flex items-center justify-center gap-6">
          <div className="flex flex-col items-center">
            <span className="tabular-nums text-[16px] font-extrabold text-white leading-tight">
              {toPersianDigits(drafts.length)}
            </span>
            <span className="mt-0.5 text-[11px] text-[#8E8E98]">بازی</span>
          </div>
          <span aria-hidden="true" className="h-6 w-px bg-white/10" />
          <div className="flex flex-col items-center">
            <span className="tabular-nums text-[16px] font-extrabold text-white leading-tight">
              {formatPersianCount(user.followers)}
            </span>
            <span className="mt-0.5 text-[11px] text-[#8E8E98]">دنبال‌کننده</span>
          </div>
          <span aria-hidden="true" className="h-6 w-px bg-white/10" />
          <div className="flex flex-col items-center">
            <span className="tabular-nums text-[16px] font-extrabold text-white leading-tight">
              {toPersianDigits(user.following)}
            </span>
            <span className="mt-0.5 text-[11px] text-[#8E8E98]">دنبال‌شده</span>
          </div>
        </div>
      </div>

      {/* Inline Avatar Picker */}
      <AnimatePresence>
        {avatarPicker && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="glass-static no-scrollbar mt-4 flex items-center gap-2.5 overflow-x-auto rounded-[20px] p-2.5">
              {AVATAR_STYLES.map((av) => (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => {
                    onUpdateUser({ avatarId: av.id });
                    setAvatarPicker(false);
                  }}
                  aria-label={`آواتار ${av.label}`}
                  className={`shrink-0 rounded-full p-0.5 transition-transform cursor-pointer ${
                    user.avatarId === av.id ? 'ring-2 ring-[#0A84FF] scale-105' : 'opacity-75'
                  }`}
                >
                  <AvatarArtwork avatarId={av.id} size={42} />
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Equal-Weight Sleek Dark Glass Action Buttons */}
      <div className="mt-5 flex gap-2.5">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={() => {
            setDisplayName(user.displayName);
            setBio(user.bio);
            setEditing((e) => !e);
          }}
          className="glass-static h-[40px] flex-1 rounded-full text-[12.5px] font-semibold text-[#F5F5F7] cursor-pointer"
        >
          ویرایش پروفایل
        </motion.button>
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onShareProfile}
          className="glass-static inline-flex h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full text-[12.5px] font-semibold text-[#F5F5F7] cursor-pointer"
        >
          <SharePlaneIcon size={14} />
          اشتراک پروفایل
        </motion.button>
      </div>

      {/* Inline Edit Form */}
      <AnimatePresence>
        {editing && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="glass-static mt-3 flex flex-col gap-2.5 rounded-[22px] p-3.5"
          >
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="نام نمایشی"
              className="h-10 rounded-xl bg-white/10 px-3 text-[13px] text-white focus:outline-none"
            />
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={2}
              placeholder="توضیح کوتاه درباره خودت"
              className="resize-none rounded-xl bg-white/10 px-3 py-2 text-[12.5px] text-white focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSaveEdit}
                className="h-9 flex-1 rounded-full bg-white text-[12px] font-bold text-black cursor-pointer"
              >
                ذخیره
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="h-9 flex-1 rounded-full bg-white/10 text-[12px] font-semibold text-white cursor-pointer"
              >
                لغو
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Slim Compact Hub Strip (Creator Hub + Total Records — NO duplicate history card!) */}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onOpenQuests}
          className="glass-static flex h-[54px] items-center justify-between rounded-full px-3.5 text-right cursor-pointer"
        >
          <span className="flex min-w-0 items-center gap-2">
            <TrophyIcon size={16} className="shrink-0 text-[#FF9F0A]" />
            <span className="truncate text-[12.5px] font-bold text-white">مرکز سازنده</span>
          </span>
          {unclaimedQuests > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FF375F] px-2 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
              {toPersianDigits(unclaimedQuests)} جایزه
            </span>
          )}
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onOpenHistory}
          className="glass-static flex h-[54px] items-center justify-between rounded-full px-3.5 text-right cursor-pointer"
        >
          <span className="truncate text-[12.5px] font-bold text-white">آمار رکوردها</span>
          <span className="shrink-0 text-[12.5px] font-extrabold text-[#FF9F0A] tabular-nums">
            {toPersianDigits(totalBestScore)}
          </span>
        </motion.button>
      </div>

      {/* Minimal Bottom-Border Underline Tab Bar (NO chunky capsule box!) */}
      <div className="mt-6 flex items-center border-b border-white/[0.08]">
        {tabItems.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative flex-1 pb-2.5 pt-1 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                active ? 'text-[#F5F5F7]' : 'text-[#8E8E98]'
              }`}
            >
              {item.label}
              {active && (
                <motion.span
                  layoutId="profile-clean-tab"
                  transition={getSpring(SPRING_LIQUID_PILL, springEnabled)}
                  className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[#F5F5F7]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Spacious 2-Column Tall Portrait Grid */}
      <div className="mt-4">
        {tab === 'created' && (
          drafts.length === 0 ? (
            <div className="glass-static mt-3 flex flex-col items-center rounded-[24px] px-5 py-7 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.08] text-white/80">
                <DraftsIcon size={24} />
              </div>
              <div className="text-[14.5px] font-extrabold text-[#F5F5F7]">
                اینجا هنوز خالیه!
              </div>
              <p className="mt-1 max-w-[230px] text-[12px] leading-relaxed text-[#8E8E98]">
                اولین بازیت رو بساز یا یه بازی توی فید ریمیکس کن.
              </p>
              {onOpenCreate && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={onOpenCreate}
                  className="liquid-glass-bright mt-4 h-[38px] rounded-full px-5 text-[12.5px] font-bold text-[#09090B] cursor-pointer"
                >
                  ساخت بازی جدید +
                </motion.button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {drafts.map((d) => (
                <div key={d.id} className="contain-card flex flex-col">
                  <div className="relative aspect-[3/4] overflow-hidden rounded-[20px] border border-white/10">
                    <GamePosterArtwork variant={d.posterVariant} coverImage={d.coverImage} />
                    {d.buildStatus === 'building' && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/55 text-[11px] font-extrabold text-[#93C5FD]">
                        در حال ساخت…
                      </div>
                    )}
                  </div>
                  <div className="mt-2 px-1">
                    <div className="truncate text-[13px] font-bold text-[#F5F5F7]">{d.title}</div>
                    <div className="text-[11px] text-[#8E8E98] tabular-nums">
                      {d.category} · {toPersianDigits(d.config.speed.toFixed(1))}x
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'liked' && (
          likedGames.length === 0 ? (
            <div className="glass-static mt-3 flex flex-col items-center rounded-[24px] px-5 py-7 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF375F]/15 text-[#FF375F]">
                <HeartIcon size={24} />
              </div>
              <div className="text-[14.5px] font-extrabold text-[#F5F5F7]">
                هنوز بازی لایک نکردی!
              </div>
              <p className="mt-1 max-w-[230px] text-[12px] leading-relaxed text-[#8E8E98]">
                برو تو فید بگرد و بازی‌هایی که خوشت میاد رو پسند کن.
              </p>
              {onGoToFeed && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={onGoToFeed}
                  className="liquid-glass-bright mt-4 h-[38px] rounded-full px-5 text-[12.5px] font-bold text-[#09090B] cursor-pointer"
                >
                  رفتن به فید
                </motion.button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {likedGames.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onPlayGame(g.id)}
                  className="contain-card flex flex-col text-right cursor-pointer"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[20px] border border-white/10">
                    <GamePosterArtwork variant={g.posterVariant} coverImage={g.coverImage} />
                  </div>
                  <div className="mt-2 px-1">
                    <div className="truncate text-[13px] font-bold text-[#F5F5F7]">{g.title}</div>
                    <div className="text-[11px] text-[#8E8E98]">{g.category}</div>
                  </div>
                </button>
              ))}
            </div>
          )
        )}

        {tab === 'saved' && (
          savedGames.length === 0 ? (
            <div className="glass-static mt-3 flex flex-col items-center rounded-[24px] px-5 py-7 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF9F0A]/15 text-[#FF9F0A]">
                <BookmarkIcon size={24} />
              </div>
              <div className="text-[14.5px] font-extrabold text-[#F5F5F7]">
                فهرست ذخیره خالیه
              </div>
              <p className="mt-1 max-w-[230px] text-[12px] leading-relaxed text-[#8E8E98]">
                بازی‌های موردعلاقه‌ات رو نشون‌گذاری کن که سریع پیداشون کنی.
              </p>
              {onGoToFeed && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={onGoToFeed}
                  className="liquid-glass-bright mt-4 h-[38px] rounded-full px-5 text-[12.5px] font-bold text-[#09090B] cursor-pointer"
                >
                  رفتن به فید
                </motion.button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {savedGames.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onPlayGame(g.id)}
                  className="contain-card flex flex-col text-right cursor-pointer"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[20px] border border-white/10">
                    <GamePosterArtwork variant={g.posterVariant} coverImage={g.coverImage} />
                  </div>
                  <div className="mt-2 px-1">
                    <div className="truncate text-[13px] font-bold text-[#F5F5F7]">{g.title}</div>
                    <div className="text-[11px] text-[#8E8E98]">{g.category}</div>
                  </div>
                </button>
              ))}
            </div>
          )
        )}

        {tab === 'history' && (
          history.length === 0 ? (
            <div className="glass-static mt-3 flex flex-col items-center rounded-[24px] px-5 py-7 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0A84FF]/15 text-[#0A84FF]">
                <ClockIcon size={24} />
              </div>
              <div className="text-[14.5px] font-extrabold text-[#F5F5F7]">
                هنوز دوری ثبت نشده
              </div>
              <p className="mt-1 max-w-[230px] text-[12px] leading-relaxed text-[#8E8E98]">
                یه دور بازی کن تا تاریخچه امتیازها و رکوردت اینجا بیاد.
              </p>
              {onGoToFeed && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={onGoToFeed}
                  className="liquid-glass-bright mt-4 h-[38px] rounded-full px-5 text-[12.5px] font-bold text-[#09090B] cursor-pointer"
                >
                  رفتن به فید
                </motion.button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {history.slice(0, 8).map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onPlayGame(h.gameId)}
                  className="glass-static contain-card flex items-center justify-between rounded-[20px] p-2.5 text-right cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-12 w-9 overflow-hidden rounded-lg border border-white/10">
                      <GamePosterArtwork variant={h.posterVariant} />
                    </div>
                    <div>
                      <div className="text-[13px] font-bold text-white">{h.title}</div>
                      <div className="text-[11px] text-[#8E8E98] tabular-nums">
                        امتیاز: {toPersianDigits(h.score)}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11.5px] font-semibold text-[#FF9F0A] tabular-nums">
                    بهترین {toPersianDigits(h.best)}
                  </span>
                </button>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
});
