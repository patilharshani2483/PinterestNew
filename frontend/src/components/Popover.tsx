import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useEscape, useIsMobile, useScrollLock } from '@/hooks';
import { cn } from '@/utils';

interface Props {
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  label: string;
  width?: number;
  align?: 'start' | 'center' | 'end';
  className?: string;
}

/** Floating panel on desktop, bottom sheet on phones. */
export function Popover(props: Props) {
  // Feeds hold dozens of closed popovers; don't give each a portal until it is first opened.
  const [used, setUsed] = useState(props.open);
  if (props.open && !used) setUsed(true);
  if (!used) return null;
  return createPortal(<AnimatePresence>{props.open && <Panel {...props} />}</AnimatePresence>, document.body);
}

function Panel({ anchor, onClose, children, label, width = 240, align = 'end', className }: Props) {
  const mobile = useIsMobile();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  useEscape(true, onClose);
  useScrollLock(mobile);

  useLayoutEffect(() => {
    if (mobile) return;
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const el = ref.current;
      if (!a || !el) return;
      const gap = 8;
      const edge = 12;
      const height = el.scrollHeight;
      const below = innerHeight - a.bottom - gap - edge;
      const above = a.top - gap - edge;
      const up = height > below && above > below;
      const maxHeight = Math.max(160, up ? above : below);
      const x = align === 'start' ? a.left : align === 'center' ? a.left + a.width / 2 - width / 2 : a.right - width;
      setPos({
        left: Math.min(Math.max(edge, x), innerWidth - width - edge),
        top: up ? a.top - gap - Math.min(height, maxHeight) : a.bottom + gap,
        maxHeight,
      });
    };
    place();
    const observer = new ResizeObserver(place);
    if (ref.current?.firstElementChild) observer.observe(ref.current.firstElementChild);
    addEventListener('resize', place);
    addEventListener('scroll', place, true);
    return () => {
      observer.disconnect();
      removeEventListener('resize', place);
      removeEventListener('scroll', place, true);
    };
  }, [mobile, anchor, align, width]);

  useEffect(() => {
    const opener = anchor.current;
    const panel = ref.current;
    panel?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel?.contains(t) && !opener?.contains(t)) onClose();
    };
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      if (panel?.contains(document.activeElement)) opener?.focus({ preventScroll: true });
    };
  }, [anchor, onClose]);

  const shared = { ref, role: 'dialog' as const, 'aria-label': label, tabIndex: -1 };
  if (mobile) {
    return (
      <>
        <motion.div className="fixed inset-0 z-[70] bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
        <motion.div
          {...shared}
          className={cn('fixed inset-x-0 bottom-0 z-[71] max-h-[85dvh] overflow-y-auto rounded-t-[32px] bg-white pb-[max(16px,env(safe-area-inset-bottom))] outline-none', className)}
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 420, damping: 40 }}
        >
          <div className="mx-auto mt-2 mb-1 h-1 w-9 rounded-full bg-line" />
          <div>{children}</div>
        </motion.div>
      </>
    );
  }
  return (
    <motion.div
      {...shared}
      style={{ width, left: pos?.left ?? 0, top: pos?.top ?? 0, maxHeight: pos?.maxHeight, visibility: pos ? 'visible' : 'hidden' }}
      className={cn('fixed z-[70] overflow-y-auto overscroll-contain rounded-2xl bg-white shadow-[0_0_16px_rgb(0_0_0/0.16)] outline-none', className)}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.12 }}
    >
      <div>{children}</div>
    </motion.div>
  );
}

interface MenuItemProps {
  children: ReactNode;
  icon?: ReactNode;
  danger?: boolean;
  onClick?: () => void;
  href?: string;
}

export function MenuItem({ children, icon, danger, onClick, href }: MenuItemProps) {
  const cls = cn('flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left font-semibold hover:bg-wash', danger && 'text-brand');
  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={cls} onClick={onClick}>
        {icon}
        {children}
      </a>
    );
  }
  return (
    <button type="button" className={cls} onClick={onClick}>
      {icon}
      {children}
    </button>
  );
}
