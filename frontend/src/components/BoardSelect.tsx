import { useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useLibrary } from '@/context/LibraryContext';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useUI } from '@/context/UIContext';
import type { Project } from '@/types';
import { cn } from '@/utils';
import { BoardPicker } from './BoardPicker';
import { Popover } from './Popover';

interface Props {
  project: Project;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}

/** "Board name ⌄" control that sits next to Save. */
export function BoardSelect({ project, className, onOpenChange }: Props) {
  const { isAuthenticated } = useOwner();
  const { targetBoard, boardsWith } = useLibrary();
  const ui = useUI();
  const toast = useToast();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpenState] = useState(false);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const current = boardsWith(project.id)[0] ?? targetBoard;
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Choose board, currently ${current?.name ?? 'Profile'}`}
        onClick={() => {
          if (!isAuthenticated) {
            toast('Sign in to save Pins to boards');
            ui.open({ type: 'auth', mode: 'login' });
            return;
          }
          setOpen(!open);
        }}
        className={cn('flex min-w-0 items-center gap-1 font-semibold', className)}
      >
        <span className="truncate">{current?.name ?? 'Profile'}</span>
        <ChevronDown size={18} strokeWidth={3} className={cn('shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} label="Save to board" width={340} align="center">
        <BoardPicker project={project} onDone={() => setOpen(false)} />
      </Popover>
    </>
  );
}
