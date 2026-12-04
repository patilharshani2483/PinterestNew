import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { queryCache } from '@/services/queryCache';
import type { Paged, Project } from '@/types';

export const PAGE_SIZE = 12;
type FetchPage = (page: number, limit: number) => Promise<Paged<Project>>;

interface Feed {
  key: string;
  items: Project[];
  page: number;
  hasMore: boolean;
  total: number;
  loading: boolean;
  error?: Error;
}

const empty = (key: string): Feed => ({ key, items: [], page: 0, hasMore: true, total: 0, loading: false });

export function useInfiniteProjects(key: string, fetchPage: FetchPage) {
  const version = useSyncExternalStore(queryCache.subscribe, queryCache.version);
  const [feed, setFeed] = useState<Feed>(() => queryCache.get<Feed>(key) ?? empty(key));
  const latest = useRef(feed);
  const fetcher = useRef(fetchPage);
  const ticket = useRef(0);
  fetcher.current = fetchPage;

  const commit = useCallback((next: Feed) => {
    latest.current = next;
    if (!next.loading && !next.error) queryCache.set(next.key, next);
    setFeed(next);
  }, []);

  const load = useCallback(
    async (from: Feed, page: number, limit = PAGE_SIZE) => {
      const mine = ++ticket.current;
      commit({ ...from, loading: true, error: undefined });
      try {
        const res = await fetcher.current(page, limit);
        if (mine !== ticket.current) return;
        const base = page === 1 ? [] : from.items;
        const seen = new Set(base.map((p) => p.id));
        commit({
          ...from,
          items: [...base, ...res.items.filter((p) => !seen.has(p.id))],
          page: Math.ceil((page * limit) / PAGE_SIZE),
          hasMore: res.meta.hasMore,
          total: res.meta.total,
          loading: false,
          error: undefined,
        });
      } catch (error) {
        if (mine === ticket.current) commit({ ...from, loading: false, error: error as Error });
      }
    },
    [commit],
  );

  useEffect(() => {
    const cached = queryCache.get<Feed>(key);
    if (cached) {
      ticket.current += 1;
      commit(cached);
      return;
    }
    // After a write, refresh as many items as are already on screen so the page doesn't jump.
    const same = latest.current.key === key;
    const shown = same ? Math.min(Math.max(latest.current.page, 1), 8) * PAGE_SIZE : PAGE_SIZE;
    void load(same ? latest.current : empty(key), 1, shown);
  }, [key, version, commit, load]);

  const loadMore = useCallback(() => {
    const f = latest.current;
    if (!f.loading && f.hasMore && f.page > 0 && !f.error) void load(f, f.page + 1);
  }, [load]);

  const retry = useCallback(() => {
    const f = latest.current;
    void load(f, f.page + 1);
  }, [load]);

  const current = feed.key === key ? feed : (queryCache.get<Feed>(key) ?? { ...empty(key), loading: true });
  return { ...current, initial: current.items.length === 0 && !current.error && (current.loading || current.page === 0), loadMore, retry };
}
