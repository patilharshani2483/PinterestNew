import { AnimatePresence, motion } from 'framer-motion';
import { useLibrary } from '@/context/LibraryContext';
import type { Project } from '@/types';
import { cn } from '@/utils';
import { buttonClass } from './Button';

/** Red "Save" that flips to black "Saved"; pressing again removes the pin from your saves. */
export function SaveButton({ project, className }: { project: Project; className?: string }) {
  const { isSaved, save, unsave } = useLibrary();
  const saved = isSaved(project.id);
  return (
    <motion.button
      type="button"
      aria-pressed={saved}
      whileTap={{ scale: 0.92 }}
      onClick={() => (saved ? unsave(project) : save(project))}
      className={cn(buttonClass(saved ? 'dark' : 'red', 'lg'), 'overflow-hidden px-4', className)}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={String(saved)} initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }} transition={{ duration: 0.15 }}>
          {saved ? 'Saved' : 'Save'}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}
