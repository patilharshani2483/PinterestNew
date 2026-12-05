import { useEffect, useRef, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useEscape, useScrollLock } from '@/hooks';
import { cn } from '@/utils';

interface Props {
  label: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),textarea,select,[tabindex]:not([tabindex="-1"])';

/** Centred dialog. Wrap in AnimatePresence to animate closing. */
export function Modal({ label, onClose, children, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEscape(true, onClose);
  useScrollLock(true);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const panel = ref.current!;
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const [first, last] = [items[0], items[items.length - 1]];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    panel.addEventListener('keydown', trap);
    return () => {
      panel.removeEventListener('keydown', trap);
      before?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <motion.div
      className="fixed inset-0 z-[60] flex overflow-y-auto overscroll-contain bg-black/60 p-3 sm:p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={cn('m-auto w-full max-w-[480px] rounded-[24px] bg-white p-5 outline-none sm:rounded-[32px] sm:p-8', className)}
        initial={{ scale: 0.95, y: 12 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
