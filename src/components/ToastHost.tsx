import { memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { eventBus } from '../services/eventBus';
import { useToastEventState } from '../services/appStore';

/**
 * Isolated Toast Host driven strictly by the Micro Event-Bus.
 * Emitting a toast never triggers a re-render of App.tsx or active tabs.
 */
export const ToastHost = memo(function ToastHost() {
  const message = useToastEventState((handler) => eventBus.on('toast', handler));

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          initial={{ opacity: 0, y: -16, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.92 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none absolute inset-x-0 top-14 z-[70] flex justify-center px-6"
        >
          <div className="liquid-glass-stage hud-glass rounded-full px-4 py-2 text-[12.5px] font-bold text-white shadow-xl">
            {message}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});
