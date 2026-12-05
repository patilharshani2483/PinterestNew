import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Ellipsis, Lock, Plus } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import { Button, IconButton } from '@/components/Button';
import { MasonryGrid, MasonrySkeleton } from '@/components/MasonryGrid';
import { MenuItem, Popover } from '@/components/Popover';
import { ShareMenu } from '@/components/ShareMenu';
import { EmptyState, ErrorState } from '@/components/States';
import { useLibrary } from '@/context/LibraryContext';
import { useOwner } from '@/context/OwnerContext';
import { useUI } from '@/context/UIContext';
import { useDocumentTitle, useQuery } from '@/hooks';
import { api, mediaUrl } from '@/services/api';
import { plural } from '@/utils';
import { NotFoundPage } from './NotFoundPage';

export function BoardPage() {
  const { id = '' } = useParams();
  const { user, isOwner } = useOwner();
  const { boards } = useLibrary();
  const { open } = useUI();
  const navigate = useNavigate();

  const mine = boards.find((b) => b.id === id);
  const fetched = useQuery(`board:${id}`, () => api.collection(id));
  const board = mine ?? fetched.data;
  const ids = board?.projectIds ?? [];
  const pins = useQuery(ids.length ? `ids:${[...ids].sort().join(',')}` : null, () => api.projectsByIds(ids));
  const last = useRef(pins.data);
  if (pins.data) last.current = pins.data;
  const ref = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  useDocumentTitle(board?.name);

  if (!board) {
    if (fetched.loading) return <div className="px-4 pt-10"><MasonrySkeleton /></div>;
    if (fetched.error && !(fetched.error as { status?: number })?.status) {
      return <ErrorState error={fetched.error} onRetry={fetched.retry} />;
    }
    return <NotFoundPage />;
  }

  const loaded = ids.length ? (pins.data ?? last.current) : [];
  const ordered = loaded && ids.map((pid) => loaded.find((p) => p.id === pid)).filter((p) => p !== undefined);
  const canEdit = Boolean(mine || isOwner || (user && board.userId === user.id));

  return (
    <div className="px-2 md:px-5">
      <header className="flex flex-col items-center px-4 pt-6 pb-8 text-center">
        {board.coverUrl && (
          <img src={mediaUrl(board.coverUrl)} alt="" className="mb-4 h-28 w-52 rounded-2xl object-cover shadow-xs" />
        )}
        <div className="flex max-w-full items-center gap-1.5">
          {board.isPrivate && <Lock size={20} className="shrink-0 text-muted" aria-label="Private board" />}
          <h1 className="min-w-0 text-3xl font-bold break-words md:text-4xl">{board.name}</h1>
          {canEdit && (
            <IconButton ref={ref} label="Board options" aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <Ellipsis strokeWidth={3} />
            </IconButton>
          )}
        </div>
        {board.description && <p className="mt-2 max-w-lg text-pretty">{board.description}</p>}
        {board.creator && (
          <Link to={`/user/${board.creator.username}`} className="mt-3 inline-flex items-center gap-2 rounded-full bg-wash px-3 py-1 text-sm font-semibold hover:bg-fill">
            <Avatar profile={board.creator} size={24} />
            <span>{board.creator.name}</span>
          </Link>
        )}
        <p className="mt-2 text-sm text-muted">
          {ordered && plural(ordered.length, 'Pin')}
          {board.isPrivate && ' · Private board'}
        </p>
        {!board.isPrivate && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <ShareMenu
              path={`/board/${board.id}`}
              title={board.name}
              description={board.description}
              image={board.coverUrl ?? ordered?.[0]?.image.url}
              subtitle={ordered ? plural(ordered.length, 'Pin') : undefined}
              badge="Board"
              gallery={ordered}
            />
            {canEdit && (
              <Button size="md" variant="red" onClick={() => open({ type: 'create-project', boardId: board.id })}>
                <Plus size={16} /> Add Pin
              </Button>
            )}
          </div>
        )}
        {board.isPrivate && canEdit && (
          <div className="mt-3 flex justify-center">
            <Button size="md" variant="red" onClick={() => open({ type: 'create-project', boardId: board.id })}>
              <Plus size={16} /> Add Pin
            </Button>
          </div>
        )}
        <Popover anchor={ref} open={menu} onClose={() => setMenu(false)} label="Board options" width={190} align="center">
          <div className="p-2">
            <MenuItem onClick={() => { setMenu(false); open({ type: 'edit-board', board }); }}>Edit board</MenuItem>
            <MenuItem danger onClick={() => { setMenu(false); open({ type: 'delete-board', board }); }}>Delete</MenuItem>
          </div>
        </Popover>
      </header>
      {pins.error && !ordered ? (
        <ErrorState error={pins.error} onRetry={pins.retry} />
      ) : !ordered ? (
        <MasonrySkeleton />
      ) : ordered.length ? (
        <MasonryGrid projects={ordered} boardId={board.id} />
      ) : (
        <EmptyState title="This board is empty" text={canEdit ? 'Add a new Pin here or save existing Pins from any feed.' : undefined}>
          {canEdit && (
            <Button variant="red" size="lg" onClick={() => open({ type: 'create-project', boardId: board.id })}>
              <Plus size={18} /> Add Pin
            </Button>
          )}
          <Button variant={canEdit ? 'gray' : 'red'} size="lg" onClick={() => navigate('/')}>Find Pins</Button>
        </EmptyState>
      )}
    </div>
  );
}
