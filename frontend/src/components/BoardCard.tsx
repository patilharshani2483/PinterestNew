import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { Ellipsis, Lock } from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { mediaUrl } from '@/services/api';
import type { Collection, Project } from '@/types';
import { plural, timeAgo } from '@/utils';
import { IconButton } from './Button';
import { Img } from './Img';
import { MenuItem, Popover } from './Popover';

interface Props {
  board: Collection;
  /** Undefined while loading. */
  projects: Project[] | undefined;
  editable?: boolean;
}

/** One large and two small covers, like a Pinterest board tile. */
export function BoardCard({ board, projects, editable }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const ui = useUI();
  const tiles = board.projectIds.map((id) => projects?.find((p) => p.id === id)).filter((p): p is Project => !!p);
  const tile = (i: number) =>
    tiles[i] && (
      <Img
        key={tiles[i].id}
        image={tiles[i].image}
        alt=""
        cover
        sizes="(max-width: 640px) 60vw, 280px"
        imgClassName="will-change-transform group-hover/board:scale-[1.04]"
      />
    );
  return (
    <article className="group/board relative">
      <Link to={`/board/${board.id}`} className="block rounded-2xl">
        <div className="relative grid aspect-[3/2] grid-cols-[2fr_1fr] grid-rows-2 gap-px overflow-hidden rounded-2xl bg-fill transition-[filter,box-shadow] duration-300 group-hover/board:brightness-95 group-hover/board:shadow-[0_10px_24px_rgba(0,0,0,0.12)]">
          {board.coverUrl ? (
            <img
              src={mediaUrl(board.coverUrl)}
              alt=""
              className="col-span-2 row-span-2 size-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/board:scale-[1.04]"
            />
          ) : (
            <>
              <span className="relative row-span-2 overflow-hidden bg-fill-hover">{tile(0)}</span>
              <span className="relative overflow-hidden bg-fill-hover">{tile(1)}</span>
              <span className="relative overflow-hidden bg-fill-hover">{tile(2)}</span>
            </>
          )}
          {board.isPrivate && (
            <span className="absolute top-2 left-2 grid size-7 place-items-center rounded-full bg-black/65 text-white" title="Private board">
              <Lock size={14} />
            </span>
          )}
        </div>
        <h3 className="mt-2 truncate pr-9 text-base font-semibold sm:text-lg md:text-xl">{board.name}</h3>
        <p className="text-sm text-muted">
          {plural(projects ? tiles.length : board.projectIds.length, 'Pin')} · {timeAgo(board.updatedAt)}
        </p>
      </Link>
      {editable && (
        <>
          <IconButton ref={ref} label={`Options for ${board.name}`} size="sm" className="absolute right-0 bottom-3" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Ellipsis size={20} strokeWidth={3} />
          </IconButton>
          <Popover anchor={ref} open={open} onClose={() => setOpen(false)} label="Board options" width={180}>
            <div className="p-2">
              <MenuItem onClick={() => { setOpen(false); ui.open({ type: 'edit-board', board }); }}>Edit board</MenuItem>
              <MenuItem danger onClick={() => { setOpen(false); ui.open({ type: 'delete-board', board }); }}>Delete</MenuItem>
            </div>
          </Popover>
        </>
      )}
    </article>
  );
}
