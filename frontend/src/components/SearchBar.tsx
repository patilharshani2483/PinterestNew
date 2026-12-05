import { useEffect, useRef, useState } from 'react';
import { createSearchParams, useLocation, useNavigate, useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, CircleX, Clock, Film, Search, X } from 'lucide-react';
import { useOwner } from '@/context/OwnerContext';
import { useEscape, useIsMobile, useLocalState, usePinLink, useQuery, useScrollLock } from '@/hooks';
import { api } from '@/services/api';
import { cn } from '@/utils';
import { Avatar } from './Avatar';
import { Img } from './Img';

type Option =
  | { kind: 'recent' | 'term'; text: string }
  | { kind: 'project'; id: string; text: string; mediaType?: 'image' | 'video' }
  | { kind: 'profile'; username: string; text: string; avatarUrl: string | null };

export function SearchBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const { isAuthenticated } = useOwner();
  const pinLink = usePinLink();
  const mobile = useIsMobile();
  const urlQuery = location.pathname === '/search' ? (params.get('q') ?? '') : '';
  const currentType = location.pathname === '/search' ? (params.get('type') ?? 'all') : 'all';
  const [text, setText] = useState(urlQuery);
  const [needle, setNeedle] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [localRecent, setLocalRecent] = useLocalState<string[]>('recent-searches', []);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setText(urlQuery), [urlQuery, location.key]);
  useEffect(() => {
    const t = setTimeout(() => setNeedle(text.trim()), 160);
    return () => clearTimeout(t);
  }, [text]);

  const { data } = useQuery(open ? `suggest:${needle.toLowerCase()}` : null, () => api.suggestions(needle));
  const historyQuery = useQuery(open && isAuthenticated ? 'search-history' : null, api.searchHistory);

  const recent: string[] = isAuthenticated
    ? (historyQuery.data?.map((h) => h.query) ?? localRecent)
    : localRecent;

  const typed = text.trim();

  const close = () => {
    setOpen(false);
    setActive(-1);
    input.current?.blur();
  };
  useEscape(open, close);
  useScrollLock(open && mobile);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) {
        setOpen(false);
        setActive(-1);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const go = (query: string) => {
    const q = query.trim();
    if (!q) return;
    setLocalRecent((all) => [q, ...all.filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, 10));
    if (isAuthenticated) {
      void api.addSearchHistory(q).then(() => historyQuery.retry()).catch(() => undefined);
    }
    setText(q);
    close();
    const searchParams: Record<string, string> = { q };
    if (currentType && currentType !== 'all') searchParams.type = currentType;
    navigate({ pathname: '/search', search: `?${createSearchParams(searchParams)}` });
  };

  const removeRecent = (term: string) => {
    setLocalRecent((all) => all.filter((r) => r.toLowerCase() !== term.toLowerCase()));
    if (isAuthenticated) {
      void api.deleteSearchHistoryItem(term).then(() => historyQuery.retry()).catch(() => undefined);
    }
  };

  const clearAllRecent = () => {
    setLocalRecent([]);
    if (isAuthenticated) {
      void api.clearSearchHistory().then(() => historyQuery.retry()).catch(() => undefined);
    }
  };

  const choose = (o: Option) => {
    if (o.kind === 'profile') {
      close();
      navigate(`/user/${o.username}`);
      return;
    }
    if (o.kind !== 'project') return go(o.text);
    close();
    const { to, state } = pinLink(o.id);
    navigate(to, { state });
  };

  const options: Option[] = typed
    ? [
        ...recent
          .filter((r) => r.toLowerCase().includes(typed.toLowerCase()) && r.toLowerCase() !== typed.toLowerCase())
          .slice(0, 2)
          .map((t) => ({ kind: 'recent' as const, text: t })),
        ...(data?.terms ?? []).map((t) => ({ kind: 'term' as const, text: t })),
        ...(data?.profiles ?? []).map((u) => ({
          kind: 'profile' as const,
          username: u.username,
          text: `${u.name} (@${u.username})`,
          avatarUrl: u.avatarUrl,
        })),
        ...(data?.projects ?? []).map((p) => ({ kind: 'project' as const, id: p.id, text: p.title, mediaType: p.mediaType })),
      ]
    : recent.map((t) => ({ kind: 'recent' as const, text: t }));

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!options.length) return;
      e.preventDefault();
      setOpen(true);
      const last = options.length - 1;
      setActive((i) => (e.key === 'ArrowDown' ? (i >= last ? -1 : i + 1) : i <= -1 ? last : i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (options[active]) choose(options[active]);
      else go(text);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={root} role="search" className={cn('min-w-0 flex-1', open && mobile ? 'fixed inset-0 z-50 flex flex-col bg-white' : 'relative')}>
      <div className={cn('flex items-center gap-2', open && mobile && 'px-3 py-3')}>
        {open && mobile && (
          <button type="button" aria-label="Close search" onClick={close} className="grid size-10 shrink-0 place-items-center rounded-full">
            <ArrowLeft />
          </button>
        )}
        <div
          className={cn(
            'flex h-12 min-w-0 flex-1 items-center rounded-3xl bg-fill pl-4 transition-shadow',
            open ? 'ring-4 ring-[#0084ff]/50' : 'hover:bg-fill-hover',
          )}
          onClick={() => input.current?.focus()}
        >
          {!open && <Search size={18} strokeWidth={2.6} className="mr-2 shrink-0 text-muted" />}
          <input
            ref={input}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setActive(-1);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded={open}
            aria-controls="search-panel"
            aria-activedescendant={active >= 0 ? `search-option-${active}` : undefined}
            aria-label="Search Pins, videos, and creators"
            placeholder="Search"
            enterKeyHint="search"
            autoComplete="off"
            className="h-full min-w-0 flex-1 bg-transparent"
          />
          {(text || open) && (
            <button
              type="button"
              aria-label="Clear search"
              className="grid size-12 shrink-0 place-items-center rounded-full"
              onClick={(e) => {
                e.stopPropagation();
                if (!text) return close();
                setText('');
                setActive(-1);
                input.current?.focus();
              }}
            >
              <CircleX size={22} className="fill-ink text-white" />
            </button>
          )}
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            id="search-panel"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className={cn(
              'overflow-y-auto bg-white p-4',
              mobile ? 'flex-1 pb-24' : 'absolute inset-x-0 top-full mt-2 max-h-[calc(100vh-110px)] rounded-2xl shadow-[0_8px_24px_rgb(0_0_0/0.16)]',
            )}
          >
            {!typed && recent.length > 0 && (
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-semibold">Recent searches</h3>
                <button type="button" className="rounded-full px-2 py-1 text-sm font-semibold text-muted hover:bg-wash" onClick={clearAllRecent}>
                  Clear history
                </button>
              </div>
            )}
            <ul role="listbox" aria-label="Suggestions" className={cn(options.length > 0 && 'mb-5')}>
              {options.map((o, i) => {
                const project = o.kind === 'project' ? data?.projects.find((p) => p.id === o.id) : undefined;
                const key =
                  o.kind === 'project'
                    ? `p-${o.id}`
                    : o.kind === 'profile'
                      ? `u-${o.username}`
                      : `${o.kind}-${o.text}`;
                return (
                  <li key={key} className={cn('flex items-center rounded-lg hover:bg-wash', active === i && 'bg-fill')}>
                    <button
                      type="button"
                      id={`search-option-${i}`}
                      role="option"
                      aria-selected={active === i}
                      onClick={() => choose(o)}
                      className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2.5 text-left"
                    >
                      {project ? (
                        <span className="relative size-8 shrink-0 overflow-hidden rounded-lg">
                          <Img image={project.image} alt="" cover sizes="72px" />
                          {project.mediaType === 'video' && (
                            <span className="absolute right-0.5 bottom-0.5 rounded bg-black/75 p-0.5 text-white">
                              <Film size={10} />
                            </span>
                          )}
                        </span>
                      ) : o.kind === 'profile' ? (
                        <Avatar profile={{ name: o.text, avatarUrl: o.avatarUrl }} size={32} />
                      ) : o.kind === 'recent' ? (
                        <Clock size={18} className="shrink-0 text-muted" />
                      ) : (
                        <Search size={18} className="shrink-0" />
                      )}
                      <span className="truncate">
                        <Highlight text={o.text} match={typed} />
                      </span>
                    </button>
                    {o.kind === 'recent' && (
                      <button
                        type="button"
                        aria-label={`Remove ${o.text} from recent searches`}
                        className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-fill-hover"
                        onClick={() => removeRecent(o.text)}
                      >
                        <X size={18} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {typed && !options.length && data && (
              <button type="button" onClick={() => go(text)} className="mb-4 flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-wash">
                <Search size={18} /> Search for “{typed}”
              </button>
            )}
            {!!data?.categories.length && (
              <section className="mb-5">
                <h3 className="mb-2 font-semibold">{typed ? 'Categories' : 'Ideas for you'}</h3>
                <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                  {data.categories.slice(0, 8).map((c) => (
                    <button
                      key={c.slug}
                      type="button"
                      onClick={() => {
                        close();
                        navigate(`/explore/${c.slug}`);
                      }}
                      className="flex items-center gap-2.5 overflow-hidden rounded-2xl bg-fill text-left font-semibold hover:bg-fill-hover sm:gap-3"
                    >
                      <span className="relative size-14 shrink-0 overflow-hidden bg-fill-hover sm:size-[72px]">
                        {c.image && <Img image={c.image} alt={c.name} cover sizes="72px" />}
                      </span>
                      <span className="line-clamp-2 min-w-0 pr-2 text-xs sm:text-sm">{c.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {!typed && !!data?.popular.length && (
              <section>
                <h3 className="mb-2 font-semibold">Popular searches</h3>
                <div className="flex flex-wrap gap-2">
                  {data.popular.map((t) => (
                    <button key={t} type="button" onClick={() => go(t)} className="rounded-2xl bg-fill px-4 py-2.5 text-sm font-semibold hover:bg-fill-hover">
                      {t}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Highlight({ text, match }: { text: string; match: string }) {
  const at = match ? text.toLowerCase().indexOf(match.toLowerCase()) : -1;
  if (at < 0) return <span className="font-semibold">{text}</span>;
  return (
    <>
      {text.slice(0, at)}
      <span className="font-semibold">{text.slice(at, at + match.length)}</span>
      {text.slice(at + match.length)}
    </>
  );
}
