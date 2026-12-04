/** In-memory response cache, so going back restores a feed instantly at its old scroll position. */
const entries = new Map<string, unknown>();
const listeners = new Set<() => void>();
let version = 0;

export const queryCache = {
  get: <T>(key: string) => entries.get(key) as T | undefined,
  set: (key: string, value: unknown) => void entries.set(key, value),
  /** Call after any write: drops everything and makes mounted queries refetch. */
  invalidate() {
    entries.clear();
    version += 1;
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  version: () => version,
};
