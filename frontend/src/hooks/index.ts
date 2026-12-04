import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigationType, type Location } from 'react-router';
import { isStorageEventFor, readLocal, writeLocal } from '@/utils/storage';

export { useQuery } from './useQuery';
export { useInfiniteProjects } from './useInfiniteProjects';

export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function useElementHeight<T extends HTMLElement>() {
  const observer = useRef<ResizeObserver | null>(null);
  const [height, setHeight] = useState(0);
  // A callback ref, because the element can mount after its parent.
  const ref = useCallback((el: T | null) => {
    observer.current?.disconnect();
    if (!el) return;
    setHeight(el.offsetHeight);
    observer.current = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.current.observe(el);
  }, []);
  return [ref, height] as const;
}

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return matches;
}
export const useIsMobile = () => useMediaQuery('(max-width: 767px)');

export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    if (!title) return;
    const previous = document.title;
    document.title = `${title} | Pinterest`;
    return () => {
      document.title = previous;
    };
  }, [title]);
}

/** State mirrored to localStorage and kept in sync across tabs. */
export function useLocalState<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => readLocal(key, fallback));
  const latest = useRef(value);
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(latest.current) : next;
      latest.current = resolved;
      writeLocal(key, resolved);
      setValue(resolved);
    },
    [key],
  );
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!isStorageEventFor(e, key)) return;
      latest.current = readLocal(key, fallback);
      setValue(latest.current);
    };
    addEventListener('storage', onStorage);
    return () => removeEventListener('storage', onStorage);
    // Only the key matters; fallback literals are recreated per render.
  }, [key]);
  return [value, set] as const;
}

/** Stack of open layers so Escape closes only the topmost one. */
const layers: (() => void)[] = [];
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !layers.length) return;
  e.preventDefault();
  layers[layers.length - 1]();
});
export function useEscape(active: boolean, onEscape: () => void) {
  const handler = useRef(onEscape);
  handler.current = onEscape;
  useEffect(() => {
    if (!active) return;
    const layer = () => handler.current();
    layers.push(layer);
    return () => {
      layers.splice(layers.indexOf(layer), 1);
    };
  }, [active]);
}

/** Locks page scrolling; nested locks are counted. */
let locks = 0;
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    locks += 1;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      locks -= 1;
      if (!locks) document.documentElement.style.overflow = '';
    };
  }, [active]);
}

/** Calls `onVisible` whenever the returned sentinel comes near the viewport. */
export function useSentinel(onVisible: () => void, enabled: boolean, watch: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const handler = useRef(onVisible);
  handler.current = onVisible;
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && handler.current(), { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
    // Re-observing after each page lets a still-visible sentinel fire again.
  }, [enabled, watch]);
  return ref;
}

const scrollPositions = new Map<string, number>();
/** Restores window scroll on back/forward and starts new pages at the top. Pin overlays don't count as pages. */
export function useScrollRestoration(page: Location) {
  const type = useNavigationType();
  useLayoutEffect(() => {
    history.scrollRestoration = 'manual';
    const target = type === 'POP' ? (scrollPositions.get(page.key) ?? 0) : 0;
    const deadline = performance.now() + 800;
    let frame = 0;
    let restoring = true;
    const stop = () => {
      restoring = false;
      cancelAnimationFrame(frame);
    };
    // Cached feeds need a frame or two to reach full height, so keep trying briefly.
    const restore = () => {
      scrollTo(0, target);
      if (Math.abs(scrollY - target) > 1 && performance.now() < deadline) frame = requestAnimationFrame(restore);
      else restoring = false;
    };
    restore();
    const save = () => {
      if (!restoring) scrollPositions.set(page.key, scrollY);
    };
    addEventListener('scroll', save, { passive: true });
    addEventListener('wheel', stop, { passive: true });
    addEventListener('touchstart', stop, { passive: true });
    return () => {
      stop();
      removeEventListener('scroll', save);
      removeEventListener('wheel', stop);
      removeEventListener('touchstart', stop);
    };
    // The navigation type belongs to the same transition as the key.
  }, [page.key]);
}

export interface PinState {
  background?: Location;
  /** How many overlay entries sit on top of the background page. */
  depth?: number;
}

/** Link props that open a pin over the current page while keeping a shareable URL. */
export function usePinLink() {
  const location = useLocation();
  const state = location.state as PinState | null;
  return useCallback(
    (id: string): { to: string; state: PinState } => ({
      to: `/pin/${id}`,
      state: { background: state?.background ?? location, depth: (state?.depth ?? 0) + 1 },
    }),
    [location, state],
  );
}
