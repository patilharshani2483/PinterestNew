import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Avatar } from '@/components/Avatar';
import { BoardCard } from '@/components/BoardCard';
import { buttonClass } from '@/components/Button';
import { FollowButton, type FollowStatus } from '@/components/FollowButton';
import { Img } from '@/components/Img';
import { MasonrySkeleton } from '@/components/MasonryGrid';
import { ProjectFeed } from '@/components/ProjectFeed';
import { EmptyState, ErrorState } from '@/components/States';
import { useOwner } from '@/context/OwnerContext';
import { useDocumentTitle, useQuery } from '@/hooks';
import { api, type SearchType } from '@/services/api';
import type { PublicUser } from '@/types';
import { cn, plural } from '@/utils';

const PASTELS = ['#83ddad', '#dbe1ff', '#92a4ff', '#fbdfff', '#ffd7d7', '#ffe0cc', '#c7f0da'];

const TYPE_TABS: { value: SearchType; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'images', label: 'Images' },
  { value: 'videos', label: 'Videos' },
  { value: 'profiles', label: 'Profiles' },
  { value: 'boards', label: 'Boards' },
];

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const category = params.get('category') ?? '';
  const type = (params.get('type') as SearchType | null) ?? 'all';
  const validType: SearchType = TYPE_TABS.some((t) => t.value === type) ? type : 'all';

  const categories = useQuery('categories', api.categories);
  const idle = useQuery('suggest:', () => api.suggestions(''));
  const metaSearch = useQuery(
    q ? `search-meta:${q.toLowerCase()}:${category}:${validType}` : null,
    () => api.search(q, category || undefined, 1, 12, validType),
  );

  useDocumentTitle(q ? `${q} results` : 'Search');

  const update = (next: { q?: string; category?: string; type?: SearchType }) => {
    const out: Record<string, string> = { q: next.q ?? q };
    const cat = next.category !== undefined ? next.category : category;
    const tp = next.type !== undefined ? next.type : validType;
    if (cat) out.category = cat;
    if (tp !== 'all') out.type = tp;
    setParams(out);
  };

  const popular = (
    <div className="flex flex-wrap justify-center gap-2">
      {idle.data?.popular.map((t) => (
        <Link key={t} to={`/search?q=${encodeURIComponent(t)}`} className={buttonClass('gray')}>
          {t}
        </Link>
      ))}
    </div>
  );

  const relatedTerms = metaSearch.data?.meta.relatedTerms ?? [];
  const profiles = metaSearch.data?.meta.profiles ?? [];
  const boards = metaSearch.data?.meta.boards ?? [];
  const boardIds = [...new Set(boards.flatMap((b) => b.projectIds))];
  const boardPins = useQuery(q && boardIds.length ? `ids:${[...boardIds].sort().join(',')}` : null, () => api.projectsByIds(boardIds));

  if (!q) {
    return (
      <EmptyState title="What are you looking for?" text="Search by topic, fashion, wedding, video, creator, or board.">
        {popular}
      </EmptyState>
    );
  }

  return (
    <div className="px-2 md:px-5">
      <h1 className="sr-only">Results for {q}</h1>

      {/* Search type tabs: All, Images, Videos, Profiles, Boards */}
      <div role="tablist" aria-label="Search type" className="no-scrollbar mb-3 flex gap-2 overflow-x-auto pt-1">
        {TYPE_TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={validType === t.value}
            onClick={() => update({ type: t.value })}
            className={cn(
              'h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors',
              validType === t.value ? 'bg-ink text-white' : 'bg-fill text-ink hover:bg-fill-hover',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Category chips & related search terms */}
      {(validType === 'all' || validType === 'images' || validType === 'videos') && (
        <div role="group" aria-label="Filter results" className="no-scrollbar mb-4 flex gap-2 overflow-x-auto pt-1">
          {[{ slug: '', name: 'All Pins', image: null }, ...(categories.data ?? [])].map((c, i) => (
            <button
              key={c.slug}
              type="button"
              aria-pressed={category === c.slug}
              onClick={() => update({ category: c.slug })}
              style={c.image && category !== c.slug ? { backgroundColor: PASTELS[(i - 1) % PASTELS.length] } : undefined}
              className={cn(
                'flex h-12 shrink-0 items-center gap-2 overflow-hidden rounded-2xl pr-4 font-semibold transition-[background-color,filter]',
                !c.image && 'pl-4',
                category === c.slug ? 'bg-ink text-white' : 'bg-fill hover:brightness-95',
              )}
            >
              {c.image && (
                <span className="relative size-12">
                  <Img image={c.image} alt="" cover sizes="48px" />
                </span>
              )}
              {c.name}
            </button>
          ))}
        </div>
      )}

      {relatedTerms.length > 0 && validType !== 'profiles' && validType !== 'boards' && (
        <div className="no-scrollbar mb-5 flex items-center gap-2 overflow-x-auto">
          <span className="shrink-0 text-xs font-semibold text-muted">Related:</span>
          {relatedTerms.map((term) => (
            <Link
              key={term}
              to={`/search?q=${encodeURIComponent(term)}${validType !== 'all' ? `&type=${validType}` : ''}`}
              className="shrink-0 rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold hover:bg-wash"
            >
              {term}
            </Link>
          ))}
        </div>
      )}

      {/* Profiles tab */}
      {validType === 'profiles' && (
        metaSearch.loading ? (
          <MasonrySkeleton />
        ) : metaSearch.error ? (
          <ErrorState error={metaSearch.error} onRetry={metaSearch.retry} />
        ) : profiles.length ? (
          <div className="mx-auto grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {profiles.map((u) => <CreatorCard key={u.id} creator={u} />)}
          </div>
        ) : (
          <EmptyState title={`No profiles found for “${q}”`} text="Try searching another name or username." />
        )
      )}

      {/* Boards tab */}
      {validType === 'boards' && (
        metaSearch.loading ? (
          <MasonrySkeleton />
        ) : metaSearch.error ? (
          <ErrorState error={metaSearch.error} onRetry={metaSearch.retry} />
        ) : boards.length ? (
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(236px,1fr))]">
            {boards.map((b) => <BoardCard key={b.id} board={b} projects={boardPins.data} />)}
          </div>
        ) : (
          <EmptyState title={`No boards found for “${q}”`} text="Try another keyword like Fashion or Wedding." />
        )
      )}

      {/* Pins / Images / Videos results */}
      {(validType === 'all' || validType === 'images' || validType === 'videos') && (
        <>
          {validType === 'all' && profiles.length > 0 && (
            <section className="mb-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-semibold">Creators</h2>
                <button type="button" onClick={() => update({ type: 'profiles' })} className="text-sm font-semibold text-muted hover:text-ink">
                  See all
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {profiles.slice(0, 3).map((u) => <CreatorCard key={u.id} creator={u} />)}
              </div>
            </section>
          )}
          {validType === 'all' && boards.length > 0 && (
            <section className="mb-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-semibold">Boards</h2>
                <button type="button" onClick={() => update({ type: 'boards' })} className="text-sm font-semibold text-muted hover:text-ink">
                  See all
                </button>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {boards.slice(0, 4).map((b) => <BoardCard key={b.id} board={b} projects={boardPins.data} />)}
              </div>
            </section>
          )}
          <ProjectFeed
            feedKey={`search:${q.toLowerCase()}:${category}:${validType}`}
            fetchPage={(page, limit) => api.search(q, category || undefined, page, limit, validType)}
            empty={
              <EmptyState
                title={`No ${validType === 'videos' ? 'video ' : ''}Pins found for “${q}”`}
                text={category ? 'Try another category, or search all Pins.' : 'Check the spelling, or try one of these popular searches.'}
              >
                {category ? (
                  <button type="button" className={buttonClass('red', 'lg')} onClick={() => update({ category: '' })}>
                    Search all Pins
                  </button>
                ) : (
                  popular
                )}
              </EmptyState>
            }
          />
        </>
      )}
    </div>
  );
}

export function CreatorCard({ creator }: { creator: PublicUser }) {
  const { user } = useOwner();
  const [followers, setFollowers] = useState(creator.followers);
  const isSelf = user?.id === creator.id;
  const status: FollowStatus = creator.followStatus ?? (creator.isFollowing ? 'following' : 'none');

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3.5 transition-shadow hover:shadow-(--shadow-float)">
      <Link to={`/user/${creator.username}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar profile={creator} size={52} />
        <div className="min-w-0">
          <p className="truncate font-semibold hover:underline">{creator.name}</p>
          <p className="truncate text-xs text-muted">@{creator.username} · {plural(followers, 'follower')}</p>
        </div>
      </Link>
      {!isSelf && (
        <FollowButton
          username={creator.username}
          initialStatus={status}
          size="md"
          idleVariant="red"
          onChange={(res) => setFollowers(res.followers)}
        />
      )}
    </div>
  );
}
