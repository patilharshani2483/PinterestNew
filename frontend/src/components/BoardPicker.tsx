import { useState } from 'react';
import { Check, Plus, Search, User } from 'lucide-react';
import { useLibrary } from '@/context/LibraryContext';
import { useUI } from '@/context/UIContext';
import { useQuery } from '@/hooks';
import { api } from '@/services/api';
import type { Project } from '@/types';
import { cn } from '@/utils';
import { Img } from './Img';

/** Board list used inside the save popover. */
export function BoardPicker({ project, onDone }: { project: Project; onDone: () => void }) {
  const { boards, isSaved, save, unsave, removeFromBoard } = useLibrary();
  const { open } = useUI();
  const [filter, setFilter] = useState('');
  const coverIds = [...new Set(boards.map((b) => b.projectIds[0]).filter(Boolean))];
  const covers = useQuery(coverIds.length ? `ids:${[...coverIds].sort().join(',')}` : null, () => api.projectsByIds(coverIds));
  const shown = boards.filter((b) => b.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const saved = isSaved(project.id);

  return (
    <div className="p-4">
      <h3 className="pt-1 pb-4 text-center text-base font-semibold">Save</h3>
      {boards.length > 4 && (
        <label className="mb-3 flex h-12 items-center gap-2 rounded-2xl border-2 border-line px-3 focus-within:border-[#0084ff]">
          <Search size={18} className="text-muted" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search your boards" aria-label="Search your boards" className="min-w-0 flex-1" />
        </label>
      )}
      <ul className="max-h-72 overflow-y-auto">
        {!filter && (
          <Row name="Profile" active={saved} onClick={() => (saved ? unsave(project) : save(project, null), onDone())}>
            <span className="grid size-12 place-items-center rounded-lg bg-fill"><User size={20} /></span>
          </Row>
        )}
        {shown.map((b) => {
          const active = b.projectIds.includes(project.id);
          const cover = covers.data?.find((p) => p.id === b.projectIds[0]);
          return (
            <Row key={b.id} name={b.name} active={active} onClick={() => (active ? removeFromBoard(project, b.id) : save(project, b.id), onDone())}>
              <span className="relative size-12 overflow-hidden rounded-lg bg-fill">{cover && <Img image={cover.image} alt="" cover sizes="48px" />}</span>
            </Row>
          );
        })}
        {filter && !shown.length && <li className="py-6 text-center text-muted">No boards match “{filter}”</li>}
      </ul>
      <button
        type="button"
        className="mt-2 flex w-full items-center gap-3 rounded-lg border-t border-line p-2 pt-3 text-left font-semibold hover:bg-wash"
        onClick={() => {
          onDone();
          open({ type: 'create-board', project });
        }}
      >
        <span className="grid size-12 place-items-center rounded-lg bg-fill-hover"><Plus /></span>
        Create board
      </button>
    </div>
  );
}

function Row({ name, active, onClick, children }: { name: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <li>
      <button type="button" onClick={onClick} aria-pressed={active} className="group/row flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-wash">
        {children}
        <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
        <span className={cn('rounded-full px-3 py-2 text-sm font-semibold', active ? 'bg-ink text-white' : 'bg-brand text-white md:opacity-0 md:group-hover/row:opacity-100 md:group-focus-visible/row:opacity-100')}>
          {active ? <Check size={16} aria-label="Saved here" /> : 'Save'}
        </span>
      </button>
    </li>
  );
}
