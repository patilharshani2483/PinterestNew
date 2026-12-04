import { useMemo, type ReactNode } from 'react';
import { useLibrary } from '@/context/LibraryContext';
import { useInfiniteProjects, useSentinel } from '@/hooks';
import type { Paged, Project } from '@/types';
import { MasonryGrid, MasonrySkeleton } from './MasonryGrid';
import { EmptyState, ErrorState, Spinner } from './States';

interface Props {
  feedKey: string;
  fetchPage: (page: number, limit: number) => Promise<Paged<Project>>;
  empty?: ReactNode;
}

/** Infinite masonry feed. */
export function ProjectFeed({ feedKey, fetchPage, empty }: Props) {
  const feed = useInfiniteProjects(feedKey, fetchPage);
  const { hidden } = useLibrary();
  const visible = useMemo(() => feed.items.filter((p) => !hidden.includes(p.id)), [feed.items, hidden]);
  const sentinel = useSentinel(feed.loadMore, feed.hasMore && !feed.loading && !feed.error, feed.page);

  if (feed.initial) return <MasonrySkeleton />;
  if (feed.error && !feed.items.length) return <ErrorState error={feed.error} onRetry={feed.retry} />;
  if (!feed.items.length) return empty ?? <EmptyState title="Nothing here yet" text="New pins will show up here once they are published." />;
  return (
    <>
      <MasonryGrid projects={visible} />
      <div ref={sentinel} className="h-px" />
      {feed.loading && <Spinner />}
      {feed.error && <ErrorState error={feed.error} onRetry={feed.retry} />}
    </>
  );
}
