import { motion, AnimatePresence } from 'framer-motion';
import type { NotificationItem } from '../types/app';
import { SPRING_IOS_SHEET, getSpring } from '../constants/motion';
import { CloseIcon, VerifiedBadge } from './Icons';
import { AvatarArtwork } from './GamePosterArtwork';

interface NotificationsSheetProps {
  open: boolean;
  notifications: NotificationItem[];
  springEnabled: boolean;
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (item: NotificationItem) => void;
}

export function NotificationsSheet({
  open,
  notifications,
  springEnabled,
  onClose,
  onMarkAllRead,
  onSelectNotification,
}: NotificationsSheetProps) {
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
            aria-label="اعلان‌ها"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={getSpring(SPRING_IOS_SHEET, springEnabled)}
            className="liquid-glass-sheet absolute inset-x-0 bottom-0 z-50 flex max-h-[72%] flex-col rounded-t-[32px] px-4 pb-7 pt-2.5"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[16px] font-extrabold text-white">اعلان‌ها</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="text-[12px] font-semibold text-[#0A84FF] cursor-pointer"
                >
                  همه خوانده شد
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="بستن"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer"
                >
                  <CloseIcon size={17} />
                </button>
              </div>
            </div>

            <div className="no-scrollbar flex-1 space-y-2 overflow-y-auto">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onSelectNotification(n)}
                  className={`flex w-full items-center gap-3 rounded-[20px] p-3 text-right transition-colors cursor-pointer ${
                    n.unread ? 'bg-white/10' : 'bg-white/[0.04]'
                  }`}
                >
                  <div className="relative shrink-0">
                    <AvatarArtwork avatarId={n.avatarId} size={40} />
                    {n.unread && (
                      <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full border-2 border-[#141418] bg-[#FF375F]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 text-[12.5px]">
                      <span className="font-bold text-white">{n.actorName}</span>
                      {n.verified && <VerifiedBadge size={13} />}
                    </div>
                    <p className="mt-0.5 text-[12px] text-white/72">{n.message}</p>
                    <span className="text-[10.5px] text-white/40">{n.timeAgo}</span>
                  </div>
                </button>
              ))}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
