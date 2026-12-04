import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Dialogs } from '@/components/Dialogs';
import { Header } from '@/components/Header';
import { BottomNav, SIDEBAR, Sidebar } from '@/components/Sidebar';
import { useLocalState, useMediaQuery } from '@/hooks';
import { cn } from '@/utils';

interface Props {
  children: ReactNode;
  /** Hides the app chrome on phones for a full-screen page. */
  immersive?: boolean;
  overlay: (left: number) => ReactNode;
}

export function AppLayout({ children, immersive, overlay }: Props) {
  const [preferExpanded, setExpanded] = useLocalState('sidebar-expanded', false);
  const tablet = useMediaQuery('(min-width: 768px)');
  const roomy = useMediaQuery('(min-width: 1024px)');
  // On tablets an expanded sidebar floats over the feed instead of squeezing it.
  const left = !tablet ? 0 : preferExpanded && roomy ? SIDEBAR.expanded : SIDEBAR.collapsed;
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[90] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white">Skip to content</a>
      <div className={cn(immersive && 'max-md:hidden')}><Header /></div>
      <Sidebar expanded={preferExpanded} onToggle={() => setExpanded((v) => !v)} />
      <motion.main id="main" initial={false} animate={{ paddingLeft: left }} transition={{ type: 'spring', stiffness: 420, damping: 40 }} className={cn('min-h-screen md:pt-20 md:pb-10', !immersive && 'pt-16 pb-20')}>
        {children}
      </motion.main>
      {overlay(left)}
      {!immersive && <BottomNav />}
      <Dialogs />
    </>
  );
}
