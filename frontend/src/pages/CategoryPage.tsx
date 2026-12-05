import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { IconButton } from '@/components/Button';
import { Img } from '@/components/Img';
import { ProjectFeed } from '@/components/ProjectFeed';
import { useDocumentTitle, useQuery } from '@/hooks';
import { api } from '@/services/api';
import { plural } from '@/utils';
import { NotFoundPage } from './NotFoundPage';

export function CategoryPage() {
  const { category: slug = '' } = useParams();
  const navigate = useNavigate();
  const { data } = useQuery('categories', api.categories);
  const category = data?.find((c) => c.slug === slug);
  useDocumentTitle(category?.name);
  if (data && !category) return <NotFoundPage />;
  return (
    <div className="px-2 md:px-5">
      <header className="relative mx-auto mt-2 mb-4 max-w-6xl overflow-hidden rounded-3xl bg-fill">
        {category?.image && (
          <Img
            image={category.image}
            alt={category.name}
            cover
            eager
            sizes="(max-width: 768px) 100vw, 1152px"
            imgClassName="object-center"
          />
        )}
        <div className="relative flex min-h-28 flex-col items-center justify-center bg-black/50 px-12 py-5 text-center text-white sm:min-h-36">
          <IconButton
            label="Back to Explore"
            tone="white"
            className="absolute top-3 left-3 size-10"
            onClick={() => navigate('/explore')}
          >
            <ArrowLeft size={22} />
          </IconButton>
          <h1 className="text-2xl font-bold drop-shadow-xs sm:text-4xl">{category?.name ?? '\u00a0'}</h1>
          {category && <p className="mt-1 text-sm font-medium text-white/90">{plural(category.count, 'Pin')}</p>}
        </div>
      </header>
      <nav aria-label="Other categories" className="no-scrollbar mb-5 flex gap-2 overflow-x-auto px-1">
        {data?.filter((c) => c.slug !== slug).map((c) => (
          <Link
            key={c.slug}
            to={`/explore/${c.slug}`}
            className="flex shrink-0 items-center gap-2 rounded-full bg-fill py-1.5 pr-3.5 pl-1.5 text-sm font-semibold hover:bg-fill-hover"
          >
            {c.image && (
              <span className="relative size-7 shrink-0 overflow-hidden rounded-full bg-fill-hover">
                <Img image={c.image} alt="" cover sizes="28px" />
              </span>
            )}
            <span>{c.name}</span>
          </Link>
        ))}
      </nav>
      <ProjectFeed feedKey={`category:${slug}`} fetchPage={(page, limit) => api.projects({ page, limit, category: slug, sort: 'trending' })} />
    </div>
  );
}
