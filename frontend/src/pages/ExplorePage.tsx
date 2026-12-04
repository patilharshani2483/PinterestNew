import { Link } from 'react-router';
import { Film } from 'lucide-react';
import { BoardCard } from '@/components/BoardCard';
import { Img } from '@/components/Img';
import { ProjectCard } from '@/components/ProjectCard';
import { ProjectFeed } from '@/components/ProjectFeed';
import { useDocumentTitle, usePinLink, useQuery } from '@/hooks';
import { api } from '@/services/api';
import type { ProjectImage } from '@/types';
import { CreatorCard } from './SearchPage';

export function ExplorePage() {
  useDocumentTitle('Explore');
  const pinLink = usePinLink();
  const featured = useQuery('featured', () => api.projects({ featured: true, sort: 'trending', limit: 8 }));
  const trendingVideos = useQuery('explore-videos', () => api.projects({ mediaType: 'video', sort: 'trending', limit: 6 }));
  const categories = useQuery('categories', api.categories);
  const tags = useQuery('tags', api.tags);
  const creators = useQuery('recommended-creators', api.recommendedCreators);
  const boards = useQuery('collections', () => api.collections());
  const boardIds = [...new Set(boards.data?.flatMap((b) => b.projectIds) ?? [])];
  const boardPins = useQuery(boardIds.length ? `ids:${[...boardIds].sort().join(',')}` : null, () => api.projectsByIds(boardIds));
  const stocked = boards.data?.filter((b) => b.projectIds.length > 0) ?? [];

  return (
    <div className="px-2 md:px-5">
      <header className="pt-4 pb-6 text-center">
        <p>{new Date().toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
        <h1 className="mt-1 text-3xl font-bold md:text-4xl">Stay inspired</h1>
      </header>

      {(!featured.data || featured.data.items.length > 0) && (
        <section aria-label="Featured inspiration" className="mx-auto grid max-w-6xl gap-2 sm:grid-cols-2 md:gap-4 lg:grid-cols-3">
          {!featured.data && placeholders(6, TILE)}
          {featured.data?.items.slice(0, 6).map((p) => (
            <Link key={p.id} {...pinLink(p.id)} className={`group relative block overflow-hidden ${TILE}`}>
              <Img image={p.image} alt="" cover eager sizes="(max-width: 640px) 100vw, 380px" imgClassName="will-change-transform group-hover:scale-[1.05]" />
              <span className="absolute inset-0 bg-linear-to-t from-black/90 via-black/45 to-black/15 transition-opacity group-hover:opacity-90" />
              <span className="absolute inset-x-0 bottom-0 p-4 text-center text-white md:p-6">
                <span className="block text-sm">{categories.data?.find((c) => c.slug === p.category)?.name ?? 'Featured'}</span>
                <span className="line-clamp-2 text-2xl leading-tight font-semibold text-balance">{p.title}</span>
              </span>
            </Link>
          ))}
        </section>
      )}

      <Heading>Browse by category</Heading>
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-2 md:grid-cols-4 md:gap-4">
        {!categories.data && placeholders(8, 'h-28 rounded-2xl md:h-32')}
        {categories.data?.map((c) => <CategoryTile key={c.slug} slug={c.slug} name={c.name} image={c.image} />)}
      </div>

      {(!trendingVideos.data || trendingVideos.data.items.length > 0) && (
        <section className="mx-auto max-w-6xl">
          <div className="mt-12 mb-5 flex items-center justify-center gap-2">
            <Film size={20} className="text-brand" />
            <h2 className="text-xl font-semibold">Trending videos</h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {!trendingVideos.data && placeholders(6, 'aspect-[3/4] rounded-2xl')}
            {trendingVideos.data?.items.map((p) => (
              <ProjectCard key={p.id} project={p} width={220} />
            ))}
          </div>
        </section>
      )}

      <Heading>Popular searches</Heading>
      <div className="mx-auto flex min-h-[120px] max-w-4xl flex-wrap content-start justify-center gap-2">
        {!tags.data && placeholders(14, 'h-10 w-28 rounded-2xl')}
        {tags.data?.map((t) => (
          <Link key={t.name} to={`/search?q=${encodeURIComponent(t.name)}`} className="rounded-2xl bg-fill px-4 py-2.5 text-sm font-semibold hover:bg-fill-hover">
            {t.name}
          </Link>
        ))}
      </div>

      {creators.data && creators.data.length > 0 && (
        <section className="mx-auto max-w-6xl">
          <Heading>Recommended creators</Heading>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {creators.data.slice(0, 6).map((u) => <CreatorCard key={u.id} creator={u} />)}
          </div>
        </section>
      )}

      {(!boards.data || stocked.length > 0) && (
        <>
          <Heading>Featured boards</Heading>
          <div className="mx-auto grid max-w-6xl gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {!boards.data && placeholders(3, 'aspect-[3/2] mb-14 rounded-2xl')}
            {stocked.slice(0, 6).map((b) => <BoardCard key={b.id} board={b} projects={boardPins.data} />)}
          </div>
        </>
      )}

      <Heading>Trending ideas</Heading>
      <ProjectFeed feedKey="trending" fetchPage={(page, limit) => api.projects({ page, limit, sort: 'trending' })} />
    </div>
  );
}

const TILE = 'h-[280px] rounded-[32px] sm:h-auto sm:aspect-[3/2]';

const placeholders = (count: number, className: string) =>
  Array.from({ length: count }, (_, i) => <span key={i} aria-hidden className={`block animate-pulse bg-fill ${className}`} />);

const Heading = ({ children }: { children: string }) => <h2 className="mt-12 mb-5 text-center text-xl font-semibold">{children}</h2>;

function CategoryTile({ slug, name, image }: { slug: string; name: string; image: ProjectImage | null }) {
  return (
    <Link to={`/explore/${slug}`} className="group relative grid h-28 place-items-center overflow-hidden rounded-2xl bg-muted md:h-32">
      {image && <Img image={image} alt="" cover sizes="(max-width: 768px) 50vw, 280px" imgClassName="will-change-transform group-hover:scale-[1.05]" />}
      <span className="absolute inset-0 bg-black/50 transition-colors group-hover:bg-black/60" />
      <span className="relative px-2 text-center text-lg font-semibold text-white">{name}</span>
    </Link>
  );
}
