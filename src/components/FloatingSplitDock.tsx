import { memo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { AppTab } from '../types/app';
import { SPRING_TACTILE_TAP, getSpring } from '../constants/motion';
import { ArrowDownIcon, DraftsIcon, ExploreIcon, FeedIcon, PlusIcon, ProfileIcon } from './Icons';

interface FloatingSplitDockProps {
  activeTab: AppTab;
  draftsBadgeCount: number;
  springEnabled: boolean;
  onSelectTab: (tab: AppTab) => void;
  onNextGame: () => void;
  onOpenCreate: () => void;
}

export const FloatingSplitDock = memo(function FloatingSplitDock({
  activeTab,
  draftsBadgeCount,
  springEnabled,
  onSelectTab,
  onNextGame,
  onOpenCreate,
}: FloatingSplitDockProps) {
  const [pulseKey, setPulseKey] = useState(0);
  const [fabRotated, setFabRotated] = useState(false);

  const handleTab = (tab: AppTab) => {
    if (tab === 'feed' && activeTab === 'feed') {
      onNextGame();
      return;
    }
    setPulseKey((k) => k + 1);
    onSelectTab(tab);
  };

  const handleFab = () => {
    setFabRotated(true);
    setTimeout(() => setFabRotated(false), 320);
    onOpenCreate();
  };

  const items: Array<{ id: AppTab; label: string }> = [
    { id: 'feed', label: activeTab === 'feed' ? 'بعدی' : 'فید' },
    { id: 'explore', label: 'کاوش' },
    { id: 'drafts', label: 'ساخته‌ها' },
    { id: 'profile', label: 'پروفایل' },
  ];

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-0 z-40 px-4"
      style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 12px)' }}
    >
      {/* Subtle OLED bottom scrim so scrolling content fades cleanly behind glass dock */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black via-black/75 to-transparent"
      />

      <div className="pointer-events-auto relative flex items-center gap-[10px]">
        {/* Main 4-Tab Liquid Glass Pill */}
        <nav
          aria-label="ناوبری اصلی"
          className="liquid-glass dock-glass flex h-[60px] flex-1 items-center justify-between rounded-full px-1.5"
        >
          {items.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
                onClick={() => handleTab(item.id)}
                className="relative flex h-[48px] flex-1 flex-col items-center justify-center rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer"
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
              >
                {isActive && (
                  <motion.span
                    layoutId="liquid-dock-pill"
                    key={`pill-${activeTab}-${pulseKey}`}
                    initial={{ scaleX: 1, scaleY: 1 }}
                    animate={
                      springEnabled
                        ? {
                            scaleX: [1, 1.24, 0.93, 1],
                            scaleY: [1, 0.82, 1.07, 1],
                          }
                        : { scaleX: 1, scaleY: 1 }
                    }
                    transition={
                      springEnabled
                        ? {
                            type: 'tween',
                            duration: 0.34,
                            times: [0, 0.35, 0.72, 1],
                            ease: [0.22, 1, 0.36, 1],
                          }
                        : { duration: 0.14 }
                    }
                    className="liquid-glass dock-glass dock-sweep absolute inset-0 overflow-hidden rounded-full bg-white/14"
                  />
                )}

                <span
                  className={`relative z-10 flex flex-col items-center justify-center gap-0.5 ${
                    isActive ? 'text-white' : 'text-white/60'
                  }`}
                >
                  <span className="relative inline-flex h-[22px] w-[22px] items-center justify-center">
                    <AnimatePresence mode="wait" initial={false}>
                      {item.id === 'feed' && activeTab === 'feed' ? (
                        <motion.span
                          key="next-arrow"
                          initial={{ y: -5, opacity: 0 }}
                          animate={{ y: 0, opacity: 1 }}
                          exit={{ y: 5, opacity: 0 }}
                          transition={{ duration: 0.16 }}
                          className="inline-flex"
                        >
                          <ArrowDownIcon size={20} />
                        </motion.span>
                      ) : item.id === 'feed' ? (
                        <motion.span
                          key="feed-icon"
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.8, opacity: 0 }}
                          transition={{ duration: 0.14 }}
                          className="inline-flex"
                        >
                          <FeedIcon size={20} />
                        </motion.span>
                      ) : item.id === 'explore' ? (
                        <ExploreIcon size={20} />
                      ) : item.id === 'drafts' ? (
                        <DraftsIcon size={19} />
                      ) : (
                        <ProfileIcon size={20} />
                      )}
                    </AnimatePresence>

                    {item.id === 'drafts' && draftsBadgeCount > 0 && (
                      <span className="tabular-nums absolute -top-1.5 -left-2 flex h-[17px] min-w-[17px] items-center justify-center rounded-full border-[1.5px] border-[#141416] bg-[#FF375F] px-1 text-[9.5px] font-bold leading-none text-white shadow-sm">
                        {draftsBadgeCount > 9 ? '۹+' : draftsBadgeCount.toLocaleString('fa-IR')}
                      </span>
                    )}
                  </span>

                  <span className="leading-none">{item.label}</span>
                </span>
              </motion.button>
            );
          })}
        </nav>

        {/* Detached Bright Frosted Crystal '+' FAB */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          animate={{ rotate: fabRotated ? 90 : 0 }}
          transition={getSpring(SPRING_TACTILE_TAP, springEnabled)}
          onClick={handleFab}
          aria-label="ساخت بازی جدید"
          className="liquid-glass-bright flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-full text-[#09090B] cursor-pointer"
        >
          <PlusIcon size={25} />
        </motion.button>
      </div>
    </div>
  );
});
