import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { motion, useIsPresent } from 'framer-motion';
import { PinView } from '@/pages/PinPage';
import { useEscape, useScrollLock, type PinState } from '@/hooks';

/** Pin detail layered over the page it was opened from, which stays mounted underneath. */
export function PinOverlay({ id, left }: { id: string; left: number }) {
  const navigate = useNavigate();
  const location = useLocation();
  const depth = (location.state as PinState | null)?.depth ?? 1;
  const scroller = useRef<HTMLDivElement>(null);
  // While animating out it must not act on a second Escape and go back too far.
  const present = useIsPresent();
  useScrollLock(present);
  useEscape(present, () => navigate(-depth));
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
    scroller.current?.focus({ preventScroll: true });
  }, [id]);
  return (
    <motion.div
      ref={scroller}
      role="dialog"
      aria-modal="false"
      aria-label="Pin"
      tabIndex={-1}
      data-testid="pin-overlay"
      className="fixed inset-0 z-50 overflow-x-hidden overflow-y-auto overscroll-contain bg-white outline-none md:top-20 md:z-[25] md:transition-[left] md:duration-200 md:ease-out"
      style={{ left }}
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.985 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
    >
      <PinView id={id} onBack={() => navigate(-1)} />
    </motion.div>
  );
}
