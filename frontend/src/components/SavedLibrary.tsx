import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { useLibrary } from '@/context/LibraryContext';
import { useOwner } from '@/context/OwnerContext';
import { useUI } from '@/context/UIContext';
import { useQuery } from '@/hooks';
import { api } from '@/services/api';
import { BoardCard } from './BoardCard';
import { Button, IconButton, buttonClass } from './Button';
import { MasonryGrid, MasonrySkeleton } from './MasonryGrid';
import { MenuItem, Popover } from './Popover';
import { EmptyState, ErrorState } from './States';

/** Every saved pin plus the viewer's boards. */
export function SavedLibrary() {
  const { savedIds, boards } = useLibrary();
  const { isAuthenticated } = useOwner();
  const { open } = useUI();
  const navigate = useNavigate();
  const ref = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  // Key on the sorted set so reordering doesn't refetch, then restore the saved order here.
  const query = useQuery(savedIds.length ? `ids:${[...savedIds].sort().join(',')}` : null, () => api.projectsByIds(savedIds));
  const last = useRef(query.data);
  if (query.data) last.current = query.data;
  const projects = savedIds.length ? (query.data ?? last.current) : [];
  const ordered = projects && savedIds.map((id) => projects.find((p) => p.id === id)).filter((p) => p !== undefined);

  return (
    <div className="px-2 md:px-5">
      <div className="mb-4 flex items-center justify-between px-2">
        <h2 className="text-xl font-semibold">Boards</h2>
        <IconButton ref={ref} label="Create" aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(!menu)}><Plus size={26} strokeWidth={2.6} /></IconButton>
        <Popover anchor={ref} open={menu} onClose={() => setMenu(false)} label="Create" width={200}>
          <div className="p-2">
            <p className="px-2 py-1 text-xs text-muted">Create</p>
            {isAuthenticated && <MenuItem onClick={() => { setMenu(false); open({ type: 'create-project' }); }}>Pin</MenuItem>}
            <MenuItem onClick={() => { setMenu(false); open({ type: 'create-board' }); }}>Board</MenuItem>
          </div>
        </Popover>
      </div>
      {boards.length > 0 ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-8 px-2 sm:grid-cols-[repeat(auto-fill,minmax(236px,1fr))] sm:gap-x-4">
          {boards.map((b) => <BoardCard key={b.id} board={b} projects={savedIds.length ? query.data : []} editable />)}
        </div>
      ) : (
        <div className="px-2">
          <p className="mb-3 text-muted">Group your saves into boards.</p>
          <Button onClick={() => open({ type: 'create-board' })}>Create board</Button>
        </div>
      )}
      <h2 className="mt-10 mb-4 px-2 text-xl font-semibold">All Pins</h2>
      {query.error && !projects ? (
        <ErrorState error={query.error} onRetry={query.retry} />
      ) : !ordered ? (
        <MasonrySkeleton />
      ) : ordered.length ? (
        <MasonryGrid projects={ordered} />
      ) : (
        <EmptyState title="You haven't saved any Pins yet" text="Save Pins you like and they will be waiting here.">
          <Button variant="red" size="lg" onClick={() => navigate('/')}>Browse Pins</Button>
          <Link to="/explore" className={buttonClass('gray', 'lg')}>Explore</Link>
        </EmptyState>
      )}
    </div>
  );
}
