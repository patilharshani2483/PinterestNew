import { useSearchParams } from 'react-router';
import { CategoryTabs } from '@/components/CategoryTabs';
import { ProjectFeed } from '@/components/ProjectFeed';
import { EmptyState } from '@/components/States';
import { useOwner } from '@/context/OwnerContext';
import { useQuery } from '@/hooks';
import { api } from '@/services/api';
import { cn } from '@/utils';
import { CreatorCard } from './SearchPage';

type FeedMode = 'for-you' | 'following' | 'explore' | 'trending';

const FEED_TABS: { value: FeedMode; label: string }[] = [
  { value: 'for-you', label: 'For You' },
  { value: 'following', label: 'Following' },
  { value: 'explore', label: 'Explore' },
  { value: 'trending', label: 'Trending' },
];

export function HomePage() {
  const [params, setParams] = useSearchParams();
  const { user, isAuthenticated } = useOwner();
  const category = params.get('category') ?? '';
  const feedParam = (params.get('feed') as FeedMode | null) ?? 'for-you';
  const feed: FeedMode = FEED_TABS.some((f) => f.value === feedParam) ? feedParam : 'for-you';

  const { data: categories } = useQuery('categories', api.categories);
  const recommended = useQuery(feed === 'following' ? 'recommended-creators' : null, api.recommendedCreators);

  const userInterests = user?.interests ?? [];
  const filteredCategories =
    feed === 'for-you' && userInterests.length > 0 && categories
      ? categories.filter((c) => userInterests.includes(c.slug))
      : (categories ?? []);
  const visibleCategories = filteredCategories.length > 0 ? filteredCategories : (categories ?? []);
  const activeCategory =
    category && visibleCategories.length > 0 && !visibleCategories.some((c) => c.slug === category) ? '' : category;

  const tabs = [{ value: '', label: 'All' }, ...visibleCategories.map((c) => ({ value: c.slug, label: c.name }))];

  const updateParams = (next: { feed?: FeedMode; category?: string }) => {
    const out: Record<string, string> = {};
    const f = next.feed ?? feed;
    let c = next.category !== undefined ? next.category : activeCategory;
    if (f === 'for-you' && userInterests.length > 0 && c && !userInterests.includes(c)) {
      c = '';
    }
    if (f !== 'for-you') out.feed = f;
    if (c) out.category = c;
    setParams(out);
  };

  return (
    <>
      <h1 className="sr-only">Home feed</h1>
      <div className="sticky top-16 z-10 bg-white px-2 pt-1 pb-2 md:top-20 md:px-3">
        <div role="tablist" aria-label="Feed mode" className="no-scrollbar mb-1.5 flex items-center gap-1.5 overflow-x-auto">
          {FEED_TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={feed === t.value}
              onClick={() => updateParams({ feed: t.value })}
              className={cn(
                'h-9 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors',
                feed === t.value ? 'bg-brand text-white' : 'bg-wash text-ink hover:bg-fill',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <CategoryTabs
          tabs={tabs}
          value={activeCategory}
          onChange={(v) => updateParams({ category: v })}
          label="Feed categories"
        />
      </div>

      <div className="px-2 md:px-5">
        <ProjectFeed
          feedKey={`home:${user?.id ?? 'anon'}:${userInterests.join(',')}:${feed}:${activeCategory}`}
          fetchPage={(page, limit) => api.projects({ page, limit, category: activeCategory || undefined, feed })}
          empty={
            feed === 'following' ? (
              <div className="mx-auto max-w-4xl py-8">
                <EmptyState
                  title={isAuthenticated ? 'Your Following feed is quiet' : 'Sign in to see your Following feed'}
                  text={
                    isAuthenticated
                      ? 'Follow creators below to see their newest Pins and videos here.'
                      : 'Log in and follow creators to build your personalized Following feed.'
                  }
                />
                {recommended.data && recommended.data.length > 0 && (
                  <section className="mt-4">
                    <h2 className="mb-4 text-center text-lg font-semibold">Recommended creators</h2>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {recommended.data.map((u) => <CreatorCard key={u.id} creator={u} />)}
                    </div>
                  </section>
                )}
              </div>
            ) : undefined
          }
        />
      </div>
    </>
  );
}
