import { useEffect, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { useLibrary } from '@/context/LibraryContext';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useUI } from '@/context/UIContext';
import { api, mediaUrl } from '@/services/api';
import type { Project } from '@/types';
import { domainOf, primaryLink } from '@/utils';
import { BoardPicker } from './BoardPicker';
import { IconButton } from './Button';
import { MenuItem, Popover } from './Popover';
import { useCopyLink } from './ShareMenu';

interface Props {
  project: Project;
  tone?: 'plain' | 'white';
  size?: 'sm' | 'md';
  className?: string;
  /** Board being viewed, which adds "Remove from board". */
  boardId?: string;
  /** Increase to open the menu from outside, e.g. after a long press. */
  openSignal?: number;
  onOpenChange?: (open: boolean) => void;
}

export function MoreMenu({ project, tone = 'plain', size = 'md', className, boardId, openSignal = 0, onOpenChange }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const [view, setViewState] = useState<'closed' | 'menu' | 'boards'>('closed');
  const { isOwner, isAuthenticated, user } = useOwner();
  const { open } = useUI();
  const { isSaved, save, unsave, hide, removeFromBoard, boards } = useLibrary();
  const toast = useToast();
  const copy = useCopyLink();
  const setView = (v: typeof view) => {
    setViewState(v);
    onOpenChange?.(v !== 'closed');
  };
  const run = (action: () => void) => () => {
    setView('closed');
    action();
  };
  useEffect(() => {
    if (openSignal) setViewState('menu');
  }, [openSignal]);
  const link = primaryLink(project);
  const saved = isSaved(project.id);
  const canManage = isOwner || Boolean(user && project.userId && user.id === project.userId);
  const downloadTarget = project.mediaType === 'video' && project.video ? project.video.url : project.image.url;

  const download = async () => {
    try {
      const res = await fetch(mediaUrl(downloadTarget));
      if (!res.ok) throw new Error();
      const href = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = href;
      a.download = `${project.id}.${downloadTarget.split('.').pop()}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      toast(project.mediaType === 'video' ? 'Video downloaded' : 'Image downloaded');
    } catch {
      toast("Couldn't download that file");
    }
  };

  return (
    <>
      <IconButton
        ref={ref}
        label="More options"
        tone={tone}
        size={size}
        className={className}
        aria-haspopup="dialog"
        aria-expanded={view !== 'closed'}
        onClick={() => setView(view === 'closed' ? 'menu' : 'closed')}
      >
        <Ellipsis size={size === 'sm' ? 18 : 24} strokeWidth={3} />
      </IconButton>
      <Popover anchor={ref} open={view !== 'closed'} onClose={() => setView('closed')} label="Pin options" width={view === 'boards' ? 340 : 230} align="start">
        {view === 'boards' ? (
          <BoardPicker project={project} onDone={() => setView('closed')} />
        ) : (
          <div className="p-2">
            <MenuItem onClick={run(() => (saved ? unsave(project) : save(project)))}>{saved ? 'Unsave' : 'Save'}</MenuItem>
            <MenuItem
              onClick={() => {
                if (!isAuthenticated) {
                  setView('closed');
                  toast('Sign in to save to a board');
                  open({ type: 'auth', mode: 'login' });
                  return;
                }
                setView('boards');
              }}
            >
              Save to board
            </MenuItem>
            {boardId && boards.some((b) => b.id === boardId) && (
              <MenuItem onClick={run(() => removeFromBoard(project, boardId))}>Remove from board</MenuItem>
            )}
            {link && <MenuItem href={link} onClick={() => setView('closed')}>Visit {domainOf(link)}</MenuItem>}
            <MenuItem
              onClick={run(() => {
                void copy(`/pin/${project.id}`, { title: project.title, description: project.description, image: project.image.url }).then((ok) => {
                  if (ok) void api.sharePin(project.id, 'copy').catch(() => undefined);
                });
              })}
            >
              Copy link
            </MenuItem>
            <MenuItem onClick={run(() => void download())}>{project.mediaType === 'video' ? 'Download video' : 'Download image'}</MenuItem>
            <MenuItem onClick={run(() => hide(project))}>Hide Pin</MenuItem>
            <MenuItem
              onClick={run(() => {
                if (!isAuthenticated) {
                  toast('Sign in to report content');
                  open({ type: 'auth', mode: 'login' });
                  return;
                }
                open({ type: 'report', projectId: project.id, title: project.title });
              })}
            >
              Report Pin
            </MenuItem>
            {canManage && (
              <div className="mt-1 border-t border-line pt-1">
                <MenuItem onClick={run(() => open({ type: 'edit-project', project }))}>Edit Pin</MenuItem>
                <MenuItem danger onClick={run(() => open({ type: 'delete-project', project }))}>Delete Pin</MenuItem>
              </div>
            )}
          </div>
        )}
      </Popover>
    </>
  );
}
