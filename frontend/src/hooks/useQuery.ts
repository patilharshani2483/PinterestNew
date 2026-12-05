import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { queryCache } from '@/services/queryCache';

interface State<T> {
  key: string | null;
  data?: T;
  error?: Error;
}

/** Cached fetch keyed by `key`. Pass null to skip. */
export function useQuery<T>(key: string | null, fetcher: () => Promise<T>) {
  const version = useSyncExternalStore(queryCache.subscribe, queryCache.version);
  const [state, setState] = useState<State<T>>(() => ({ key, data: key ? queryCache.get<T>(key) : undefined }));
  const [attempt, setAttempt] = useState(0);
  const forceAttemptRef = useRef(0);

  useEffect(() => {
    if (key === null) return;
    const isForcedRetry = attempt !== forceAttemptRef.current;
    forceAttemptRef.current = attempt;
    const cached = queryCache.get<T>(key);
    if (!isForcedRetry && cached !== undefined) {
      setState({ key, data: cached });
      return;
    }
    let live = true;
    fetcher().then(
      (data) => {
        queryCache.set(key, data);
        if (live) setState({ key, data });
      },
      (error: Error) => live && setState((s) => ({ key, data: s.key === key ? s.data : undefined, error })),
    );
    return () => {
      live = false;
    };
    // The key identifies the request; the fetcher closure may change every render.
  }, [key, version, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const current = state.key === key ? state : { data: key ? queryCache.get<T>(key) : undefined, error: undefined };
  return { data: current.data, error: current.error, loading: key !== null && !current.data && !current.error, retry };
}
