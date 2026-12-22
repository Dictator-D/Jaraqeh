import { memo, startTransition, useCallback, useEffect, useState } from 'react';
import type { GameItem } from '../types/app';
import { toPersianDigits } from '../data/initialData';

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenEnabled?: boolean;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

function isRunningAsApp(): boolean {
  if (typeof window === 'undefined') return true;
  const dmStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const dmFullscreen = window.matchMedia?.('(display-mode: fullscreen)').matches ?? false;
  const dmMinimalUi = window.matchMedia?.('(display-mode: minimal-ui)').matches ?? false;
  const dmWco = window.matchMedia?.('(display-mode: window-controls-overlay)').matches ?? false;
  const iosStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
  const isTwa = typeof document !== 'undefined' && document.referrer.startsWith('android-app://');
  const ua = navigator.userAgent || '';
  const isWebView = /;\s*wv\)/i.test(ua);
  const win = window as Window & {
    Android?: unknown;
    Capacitor?: unknown;
    ReactNativeWebView?: unknown;
  };
  const hasNativeBridge = Boolean(win.Android || win.Capacitor || win.ReactNativeWebView);

  return dmStandalone || dmFullscreen || dmMinimalUi || dmWco || iosStandalone || isTwa || isWebView || hasNativeBridge;
}

function canUseFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as WebkitDocument;
  const el = document.documentElement as WebkitElement;
  return Boolean(
    doc.fullscreenEnabled ||
      doc.webkitFullscreenEnabled ||
      typeof el.requestFullscreen === 'function' ||
      typeof el.webkitRequestFullscreen === 'function'
  );
}

function getIsFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as WebkitDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}
import {
  BookmarkIcon,
  JaraqehWordmark,
  ChevronLeftIcon,
  ClockIcon,
  CloseIcon,
  GearIcon,
  HeartIcon,
} from './Icons';
import { GamePosterArtwork } from './GamePosterArtwork';

interface PlaylistsDrawerProps {
  open: boolean;
  games: GameItem[];
  likedIds: string[];
  bookmarkedIds: string[];
  historyCount: number;
  springEnabled: boolean;
  onClose: () => void;
  onSelectFilter: (filter: 'all' | 'mine' | 'following' | 'liked' | 'saved') => void;
  onPlayGame: (gameId: string) => void;
  onOpenSettings: () => void;
  onOpenHistory: () => void;
}

const COLLAGES = [
  {
    id: 'col-day',
    title: 'آرکید و رفلکس',
    count: 4,
    variants: ['spark-neon', 'stack-paper', 'spark-crimson', 'stack-matcha'],
    firstGameId: 'game-spark-1',
  },
  {
    id: 'col-vibe',
    title: 'پازل و غروب',
    count: 4,
    variants: ['flux-aurora', 'hop-golden', 'pocket-lavender', 'hop-clay'],
    firstGameId: 'game-flux-1',
  },
] as const;

/**
 * Keep-Alive Slide-Out Drawer (V4.2)
 * Stays mounted in DOM and animates strictly with GPU transform: translate3d & opacity.
 * ZERO backdrop-filter on panel or backdrop for locked 60fps open/close transitions.
 */
export const PlaylistsDrawer = memo(function PlaylistsDrawer({
  open,
  games,
  likedIds,
  bookmarkedIds,
  historyCount,
  springEnabled,
  onClose,
  onSelectFilter,
  onPlayGame,
  onOpenSettings,
  onOpenHistory,
}: PlaylistsDrawerProps) {
  const [scope, setScope] = useState<'all' | 'mine' | 'following'>('all');
  const [showFullscreenBtn, setShowFullscreenBtn] = useState<boolean>(
    () => !isRunningAsApp() && canUseFullscreen()
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => getIsFullscreen());
  const instantClass = springEnabled ? '' : 'sheet-instant';

  useEffect(() => {
    const syncState = () => {
      setShowFullscreenBtn(!isRunningAsApp() && canUseFullscreen());
      setIsFullscreen(getIsFullscreen());
    };
    syncState();

    document.addEventListener('fullscreenchange', syncState);
    document.addEventListener('webkitfullscreenchange', syncState);

    const mqStandalone = window.matchMedia?.('(display-mode: standalone)');
    const mqFullscreen = window.matchMedia?.('(display-mode: fullscreen)');
    mqStandalone?.addEventListener?.('change', syncState);
    mqFullscreen?.addEventListener?.('change', syncState);

    return () => {
      document.removeEventListener('fullscreenchange', syncState);
      document.removeEventListener('webkitfullscreenchange', syncState);
      mqStandalone?.removeEventListener?.('change', syncState);
      mqFullscreen?.removeEventListener?.('change', syncState);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      const doc = document as WebkitDocument;
      const el = document.documentElement as WebkitElement;
      if (getIsFullscreen()) {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } else {
        if (typeof el.requestFullscreen === 'function') {
          await el.requestFullscreen({ navigationUI: 'hide' });
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          await el.webkitRequestFullscreen();
        }
      }
      setIsFullscreen(getIsFullscreen());
      onClose();
    } catch {
      // Some mobile browsers may reject fullscreen silently if not supported
    }
  }, [onClose]);

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden={!open}
        data-drawer-open={open ? 'true' : 'false'}
        className={`drawer-backdrop ${instantClass}`}
      />
      <aside
        aria-label="منوی پلی‌لیست‌ها"
        aria-hidden={!open}
        data-drawer-open={open ? 'true' : 'false'}
        className={`drawer-panel no-scrollbar flex flex-col overflow-y-auto px-4 pb-8 pt-5 ${instantClass}`}
      >
        <div className="mb-5 flex items-center justify-between">
          <JaraqehWordmark height={22} />
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن منو"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white active:scale-90 transition-transform will-change-transform cursor-pointer"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        {/* Scope segmented tabs */}
        <div className="mb-4 flex items-center gap-1 rounded-full bg-white/[0.07] p-1">
          {(
            [
              { id: 'all', label: 'همه' },
              { id: 'mine', label: 'مال من' },
              { id: 'following', label: 'دنبال‌شده' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                startTransition(() => {
                  setScope(t.id);
                  onSelectFilter(t.id);
                });
              }}
              className={`h-8 flex-1 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer ${
                scope === t.id ? 'bg-white text-black' : 'text-white/65'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Saved / Liked / History rows */}
        <div className="glass-static mb-5 overflow-hidden rounded-[22px]">
          <button
            type="button"
            onClick={() => {
              onSelectFilter('liked');
              onClose();
            }}
            className="flex w-full items-center justify-between border-b border-white/[0.08] px-3.5 py-3 text-right hover:bg-white/[0.04] cursor-pointer"
          >
            <span className="flex items-center gap-2.5 text-[13px] font-semibold text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF375F]/18 text-[#FF375F]">
                <HeartIcon size={16} filled />
              </span>
              لایک‌شده‌ها
            </span>
            <span className="flex items-center gap-1 text-[12px] text-white/55 tabular-nums">
              {toPersianDigits(likedIds.length)}
              <ChevronLeftIcon size={15} />
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectFilter('saved');
              onClose();
            }}
            className="flex w-full items-center justify-between border-b border-white/[0.08] px-3.5 py-3 text-right hover:bg-white/[0.04] cursor-pointer"
          >
            <span className="flex items-center gap-2.5 text-[13px] font-semibold text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF9F0A]/18 text-[#FF9F0A]">
                <BookmarkIcon size={16} filled />
              </span>
              ذخیره‌شده‌ها
            </span>
            <span className="flex items-center gap-1 text-[12px] text-white/55 tabular-nums">
              {toPersianDigits(bookmarkedIds.length)}
              <ChevronLeftIcon size={15} />
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenHistory();
            }}
            className="flex w-full items-center justify-between px-3.5 py-3 text-right hover:bg-white/[0.04] cursor-pointer"
          >
            <span className="flex items-center gap-2.5 text-[13px] font-semibold text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF]/18 text-[#0A84FF]">
                <ClockIcon size={16} />
              </span>
              تاریخچه
            </span>
            <span className="flex items-center gap-1 text-[12px] text-white/55 tabular-nums">
              {toPersianDigits(historyCount)}
              <ChevronLeftIcon size={15} />
            </span>
          </button>
        </div>

        {/* 2x2 Collage cards */}
        <div className="mb-2 text-[12px] font-bold text-white/60">کلکسیون‌های دست‌چین</div>
        <div className="grid grid-cols-2 gap-2.5">
          {COLLAGES.map((col) => (
            <button
              key={col.id}
              type="button"
              onClick={() => {
                onPlayGame(col.firstGameId);
                onClose();
              }}
              className="glass-static overflow-hidden rounded-[18px] p-1.5 text-right active:scale-95 transition-transform will-change-transform cursor-pointer"
            >
              <div className="grid aspect-square grid-cols-2 gap-1 overflow-hidden rounded-[12px]">
                {col.variants.map((v) => (
                  <div key={v} className="overflow-hidden">
                    <GamePosterArtwork variant={v} />
                  </div>
                ))}
              </div>
              <div className="mt-2 px-1">
                <div className="truncate text-[11.5px] font-bold text-white">{col.title}</div>
                <div className="text-[10px] text-white/50 tabular-nums">
                  {toPersianDigits(col.count)} بازی
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Quick jump list */}
        <div className="mt-auto pt-6 flex flex-col gap-2.5">
          {showFullscreenBtn && (
            <button
              type="button"
              onClick={toggleFullscreen}
              className="glass-static flex h-[44px] w-full items-center justify-between rounded-full px-4 text-[13px] font-semibold text-white cursor-pointer active:scale-[0.98] transition-transform"
            >
              <span className="flex items-center gap-2">
                {isFullscreen ? (
                  <svg
                    width={17}
                    height={17}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                    <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                    <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                    <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                  </svg>
                ) : (
                  <svg
                    width={17}
                    height={17}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M15 3h6v6" />
                    <path d="M9 21H3v-6" />
                    <path d="M21 3l-7 7" />
                    <path d="M3 21l7-7" />
                  </svg>
                )}
                {isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
              </span>
              <span className="text-[10.5px] font-medium text-white/50">مرورگر</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="glass-static flex h-[44px] w-full items-center justify-between rounded-full px-4 text-[13px] font-semibold text-white cursor-pointer active:scale-[0.98] transition-transform"
          >
            <span className="flex items-center gap-2">
              <GearIcon size={18} />
              تنظیمات جرقه
            </span>
            <ChevronLeftIcon size={15} />
          </button>
          <div className="mt-3 text-center text-[10.5px] text-white/35 tabular-nums">
            {toPersianDigits(games.length)} بازی فعال · v4.5.0
          </div>
        </div>
      </aside>
    </>
  );
});
