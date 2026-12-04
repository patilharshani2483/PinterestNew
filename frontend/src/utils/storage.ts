const PREFIX = 'pinterest:';

// Saves and boards from before the project was renamed move to the new keys once.
try {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith('folio:')) continue;
    const next = PREFIX + key.slice(6);
    if (localStorage.getItem(next) === null) localStorage.setItem(next, localStorage.getItem(key)!);
    localStorage.removeItem(key);
  }
} catch {
  // Storage is blocked; there is nothing to move.
}

export function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked; the in-memory state still works this session.
  }
}

export function removeLocal(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // Same as above.
  }
}

export const isStorageEventFor = (e: StorageEvent, key: string) => e.key === PREFIX + key;
