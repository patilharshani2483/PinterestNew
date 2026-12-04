import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { IconButton } from '@/components/Button';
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
      <header className="relative flex flex-col items-center px-12 pt-4 pb-4 text-center">
        <IconButton label="Back to Explore" className="absolute top-3 left-0" onClick={() => navigate('/explore')}><ArrowLeft size={26} /></IconButton>
        <h1 className="text-3xl font-bold md:text-4xl">{category?.name ?? '\u00a0'}</h1>
        {category && <p className="mt-1 text-muted">{plural(category.count, 'Pin')}</p>}
      </header>
      <nav aria-label="Other categories" className="no-scrollbar mb-5 flex gap-2 overflow-x-auto md:justify-center">
        {data?.filter((c) => c.slug !== slug).map((c) => (
          <Link key={c.slug} to={`/explore/${c.slug}`} className="shrink-0 rounded-2xl bg-fill px-4 py-2.5 text-sm font-semibold hover:bg-fill-hover">{c.name}</Link>
        ))}
      </nav>
      <ProjectFeed feedKey={`category:${slug}`} fetchPage={(page, limit) => api.projects({ page, limit, category: slug, sort: 'trending' })} />
    </div>
  );
}
