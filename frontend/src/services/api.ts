import type {
  Admin,
  Category,
  Collection,
  CommentItem,
  FollowRequestItem,
  Message,
  NotificationItem,
  PageMeta,
  Paged,
  PinCreator,
  Profile,
  ProfileInput,
  Project,
  ProjectInput,
  PublicUser,
  SearchHistoryItem,
  Suggestions,
  Tag,
  User,
} from '@/types';

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

/** Uploaded and bundled media come back as server-relative paths. */
export const mediaUrl = (path: string) => (path.startsWith('/') ? BASE + path : path);

/** Bundled images ship with a 474px variant for grid-sized slots. */
export function imageSrcSet(image: { url: string; width: number }) {
  const name = /^\/media\/([\w.-]+)$/.exec(image.url)?.[1];
  return name && image.width > 474 ? `${mediaUrl(`/media/474/${name}`)} 474w, ${mediaUrl(image.url)} ${image.width}w` : undefined;
}

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Fired when the server no longer accepts the user's session. */
export const SESSION_ENDED = 'pinterest:session-ended';

type Query = Record<string, string | number | boolean | undefined>;

const STATELESS_FLAG_KEY = 'pinterest:stateless';
const VIEWER_ID_KEY = 'pinterest:viewer-id';

function readRawKey(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRawKey(key: string, val: string | null) {
  try {
    if (val === null) localStorage.removeItem(key);
    else localStorage.setItem(key, val);
  } catch {
    // ignore storage errors
  }
}

let isStatelessServer = readRawKey(STATELESS_FLAG_KEY) === '1';
let currentViewerId: string | null = readRawKey(VIEWER_ID_KEY);

function setViewerId(id: string | null) {
  currentViewerId = id;
  writeRawKey(VIEWER_ID_KEY, id);
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

type StoredProfile = Pick<Profile, 'id' | 'name' | 'username' | 'bio' | 'avatarUrl' | 'coverUrl' | 'website' | 'socials' | 'requireFollowApproval'>;
type FollowMap = Record<string, { isFollowing: boolean; followers: number }>;

function readProfileOverride(userId: string | null | undefined): StoredProfile | null {
  if (!isStatelessServer || !userId) return null;
  return readStorage<StoredProfile | null>(`pinterest:vp:${userId}`, null);
}

function applyProfileToUser<T extends { id?: string }>(u: T): T {
  const ov = readProfileOverride(u.id);
  if (!ov) return u;
  return {
    ...u,
    name: ov.name,
    username: ov.username,
    bio: ov.bio,
    avatarUrl: ov.avatarUrl,
    coverUrl: ov.coverUrl,
    website: ov.website,
    socials: ov.socials,
    requireFollowApproval: ov.requireFollowApproval,
  } as T;
}

function applyProfileToCreator(c: PinCreator | null | undefined): PinCreator | null {
  if (!c) return null;
  const ov = readProfileOverride(c.id);
  if (!ov) return c;
  return { ...c, name: ov.name, username: ov.username, avatarUrl: ov.avatarUrl };
}

function readFollowMap(): FollowMap {
  if (!isStatelessServer || !currentViewerId) return {};
  return readStorage<FollowMap>(`pinterest:vf:${currentViewerId}`, {});
}

function applyFollowToUser<T extends { username: string; followers?: number; isFollowing?: boolean; followStatus?: 'none' | 'requested' | 'following' }>(u: T): T {
  const map = readFollowMap();
  const entry = map[u.username.toLowerCase()];
  if (!entry) return u;
  return {
    ...u,
    isFollowing: entry.isFollowing,
    followStatus: entry.isFollowing ? 'following' : 'none',
    ...(typeof u.followers === 'number' ? { followers: entry.followers } : {}),
  };
}

function readLocalBoards(): Collection[] {
  if (!isStatelessServer || !currentViewerId) return [];
  return readStorage<Collection[]>(`pinterest:vb:${currentViewerId}`, []);
}

function writeLocalBoards(boards: Collection[]) {
  if (!isStatelessServer || !currentViewerId) return;
  writeStorage(`pinterest:vb:${currentViewerId}`, boards.slice(0, 30));
}

function readDeletedBoardIds(): string[] {
  if (!isStatelessServer || !currentViewerId) return [];
  return readStorage<string[]>(`pinterest:vb-del:${currentViewerId}`, []);
}

function addDeletedBoardId(id: string) {
  if (!isStatelessServer || !currentViewerId) return;
  const list = readDeletedBoardIds();
  if (!list.includes(id)) writeStorage(`pinterest:vb-del:${currentViewerId}`, [id, ...list].slice(0, 40));
}

function readLocalSavedIds(): string[] | null {
  if (!isStatelessServer || !currentViewerId) return null;
  return readStorage<string[] | null>(`pinterest:vs:${currentViewerId}`, null);
}

function writeLocalSavedIds(ids: string[]) {
  if (!isStatelessServer || !currentViewerId) return;
  writeStorage(`pinterest:vs:${currentViewerId}`, [...new Set(ids)].slice(0, 200));
}

function addPinToLocalBoard(pinId: string, boardId?: string | null) {
  if (!isStatelessServer || !currentViewerId) return;
  const saved = readLocalSavedIds() ?? [];
  if (!saved.includes(pinId)) writeLocalSavedIds([pinId, ...saved]);
  if (!boardId) return;
  const boards = readLocalBoards();
  const idx = boards.findIndex((b) => b.id === boardId);
  if (idx >= 0) {
    const b = boards[idx];
    if (!b.projectIds.includes(pinId)) {
      boards[idx] = { ...b, projectIds: [pinId, ...b.projectIds], updatedAt: new Date().toISOString() };
      writeLocalBoards(boards);
    }
  }
}

async function request<T>(method: string, path: string, options: { query?: Query; body?: unknown } = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(options.query ?? {})) if (v !== undefined && v !== '') params.set(k, String(v));
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) body = options.body;
  else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}${params.size ? `?${params}` : ''}`, { method, headers, body, credentials: 'include' });
  } catch {
    throw new ApiRequestError(0, "Can't reach the server. Check your connection and try again.");
  }
  if (res.headers.get('X-Vercel-Stateless') === '1') {
    isStatelessServer = true;
    writeRawKey(STATELESS_FLAG_KEY, '1');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    if (res.status === 401 && !path.startsWith('/auth/')) {
      setViewerId(null);
      dispatchEvent(new Event(SESSION_ENDED));
    }
    const details: { field: string; message: string }[] = Array.isArray(json?.error?.details) ? json.error.details : [];
    const fields = Object.fromEntries(details.map((d) => [d.field.split('.')[0], d.message]));
    throw new ApiRequestError(res.status, details[0]?.message ?? json?.error?.message ?? 'Something went wrong', fields);
  }
  return json as { data: T; meta: PageMeta };
}

function uploadWithProgress<T>(path: string, formData: FormData, onProgress?: (percent: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE}/api${path}`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => {
      let json: any = null;
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        // ignored
      }
      if (xhr.status >= 200 && xhr.status < 300 && json?.success) {
        resolve(json.data as T);
      } else {
        if (xhr.status === 401) dispatchEvent(new Event(SESSION_ENDED));
        const details: { field: string; message: string }[] = Array.isArray(json?.error?.details) ? json.error.details : [];
        const fields = Object.fromEntries(details.map((d) => [d.field.split('.')[0], d.message]));
        reject(new ApiRequestError(xhr.status, details[0]?.message ?? json?.error?.message ?? 'Upload failed', fields));
      }
    };
    xhr.onerror = () => reject(new ApiRequestError(0, "Can't reach the server during upload."));
    xhr.send(formData);
  });
}

const data = <T>(method: string, path: string, options?: Parameters<typeof request>[2]) =>
  request<T>(method, path, options).then((r) => r.data);
const paged = <T>(path: string, query: Query): Promise<Paged<T>> =>
  request<T[]>('GET', path, { query }).then((r) => ({ items: r.data, meta: r.meta }));
const enc = encodeURIComponent;

export interface ProjectQuery {
  page?: number;
  limit?: number;
  category?: string;
  tag?: string;
  featured?: boolean;
  sort?: 'recent' | 'oldest' | 'trending' | 'title';
  feed?: 'for-you' | 'following' | 'explore' | 'trending';
  mediaType?: 'image' | 'video';
  userId?: string;
  username?: string;
}

export type SearchType = 'all' | 'images' | 'videos' | 'profiles' | 'boards';

const LOCAL_PINS_KEY = 'pinterest:vercel-local-pins';

function readLocalPins(): Project[] {
  try {
    const raw = localStorage.getItem(LOCAL_PINS_KEY);
    return raw ? (JSON.parse(raw) as Project[]) : [];
  } catch {
    return [];
  }
}

function writeLocalPins(pins: Project[]) {
  try {
    localStorage.setItem(LOCAL_PINS_KEY, JSON.stringify(pins.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

function saveLocalPin(pin: Project) {
  if (!pin.image?.url?.startsWith('data:')) return;
  const list = readLocalPins().filter((p) => p.id !== pin.id);
  writeLocalPins([pin, ...list]);
}

function removeLocalPin(id: string) {
  const list = readLocalPins();
  if (list.some((p) => p.id === id)) writeLocalPins(list.filter((p) => p.id !== id));
}

function mergeLocalPins(items: Project[], q: ProjectQuery): Project[] {
  const local = readLocalPins();
  if (!local.length) return items;
  const existing = new Set(items.map((p) => p.id));
  const extra = local.filter((p) => {
    if (existing.has(p.id)) return false;
    if (q.category && p.category !== q.category) return false;
    if (q.tag && !p.tags.includes(q.tag)) return false;
    if (q.mediaType && p.mediaType !== q.mediaType) return false;
    if (q.userId && p.userId !== q.userId) return false;
    if (q.username && p.creator?.username.toLowerCase() !== q.username.toLowerCase()) return false;
    if (q.feed === 'following') return false;
    return true;
  });
  return extra.length && (q.page ?? 1) === 1 ? [...extra, ...items] : items;
}

export const api = {
  async projects(q: ProjectQuery = {}) {
    const res = await paged<Project>('/projects', { ...q });
    let items = res.items;
    if (isStatelessServer && q.feed === 'following' && (q.page ?? 1) === 1) {
      const followMap = readFollowMap();
      const followedNames = Object.entries(followMap)
        .filter(([, v]) => v.isFollowing)
        .map(([uname]) => uname);
      const present = new Set(items.map((p) => p.creator?.username.toLowerCase()).filter(Boolean));
      const missing = followedNames.filter((u) => !present.has(u));
      if (missing.length) {
        const extraPages = await Promise.all(
          missing.slice(0, 6).map((u) => paged<Project>('/projects', { username: u, limit: 12 }).catch(() => ({ items: [] as Project[] }))),
        );
        const seen = new Set(items.map((p) => p.id));
        const added = extraPages.flatMap((r) => r.items).filter((p) => !seen.has(p.id));
        if (added.length) items = [...items, ...added];
      }
    }
    const merged = mergeLocalPins(items, q).map((p) => ({ ...p, creator: applyProfileToCreator(p.creator) }));
    return { ...res, items: merged };
  },
  async project(id: string) {
    try {
      const p = await data<Project>('GET', `/projects/${enc(id)}`);
      return { ...p, creator: applyProfileToCreator(p.creator) };
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 404) {
        const local = readLocalPins().find((p) => p.id === id || p.slug === id);
        if (local) return { ...local, creator: applyProfileToCreator(local.creator) };
      }
      throw err;
    }
  },
  async related(id: string) {
    try {
      return await data<Project[]>('GET', `/projects/${enc(id)}/related`);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 404) {
        const local = readLocalPins().find((p) => p.id === id);
        if (local) return (await paged<Project>('/projects', { category: local.category, limit: 18 })).items;
      }
      throw err;
    }
  },
  async createProject(body: ProjectInput) {
    const saved = await data<Project>('POST', '/projects', { body });
    saveLocalPin(saved);
    if (body.boardId) addPinToLocalBoard(saved.id, body.boardId);
    return saved;
  },
  async updateProject(id: string, body: Partial<ProjectInput>) {
    const saved = await data<Project>('PUT', `/projects/${enc(id)}`, { body });
    saveLocalPin(saved);
    return saved;
  },
  async deleteProject(id: string) {
    removeLocalPin(id);
    return data<{ id: string }>('DELETE', `/projects/${enc(id)}`);
  },
  async projectsByIds(ids: string[]) {
    const all: Project[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      all.push(...(await paged<Project>('/projects', { ids: ids.slice(i, i + 100).join(','), limit: 100 })).items);
    }
    const found = new Set(all.map((p) => p.id));
    const missing = ids.filter((id) => !found.has(id));
    if (missing.length) {
      const localMap = new Map(readLocalPins().map((p) => [p.id, p]));
      for (const id of missing) {
        const p = localMap.get(id);
        if (p) all.push(p);
      }
    }
    return all;
  },

  categories: () => data<Category[]>('GET', '/categories'),
  tags: () => data<Tag[]>('GET', '/tags'),
  async search(q: string, category: string | undefined, page: number, limit: number, type: SearchType = 'all') {
    const res = await paged<Project>('/search', { q, category, type, page, limit });
    if (!isStatelessServer) return res;
    return {
      ...res,
      items: res.items.map((p) => ({ ...p, creator: applyProfileToCreator(p.creator) })),
      meta: {
        ...res.meta,
        profiles: res.meta.profiles?.map((u) => applyFollowToUser(applyProfileToUser(u))),
      },
    };
  },
  suggestions: (q: string) => data<Suggestions>('GET', '/search/suggestions', { query: { q } }),

  searchHistory: () => data<SearchHistoryItem[]>('GET', '/search/history'),
  addSearchHistory: (query: string) => data<SearchHistoryItem[]>('POST', '/search/history', { body: { query } }),
  deleteSearchHistoryItem: (id: string) => data<{ ok: boolean }>('DELETE', `/search/history/${enc(id)}`),
  clearSearchHistory: () => data<{ ok: boolean }>('DELETE', '/search/history'),

  async profile() {
    const p = await data<Profile>('GET', '/profile');
    return applyProfileToUser(p);
  },
  async updateProfile(body: Partial<ProfileInput>) {
    const saved = await data<Profile>('PUT', '/profile', { body });
    if (isStatelessServer && saved.id) {
      setViewerId(saved.id);
      const toStore: StoredProfile = {
        id: saved.id,
        name: saved.name,
        username: saved.username,
        bio: saved.bio,
        avatarUrl: body.avatarUrl !== undefined ? body.avatarUrl : saved.avatarUrl,
        coverUrl: body.coverUrl !== undefined ? body.coverUrl : saved.coverUrl,
        website: saved.website,
        socials: saved.socials,
        requireFollowApproval: saved.requireFollowApproval,
      };
      writeStorage(`pinterest:vp:${saved.id}`, toStore);
      const localPins = readLocalPins();
      if (localPins.some((p) => p.userId === saved.id)) {
        writeLocalPins(
          localPins.map((p) =>
            p.userId === saved.id && p.creator
              ? { ...p, creator: { ...p.creator, name: saved.name, username: saved.username, avatarUrl: toStore.avatarUrl } }
              : p,
          ),
        );
      }
      return { ...saved, avatarUrl: toStore.avatarUrl, coverUrl: toStore.coverUrl };
    }
    return saved;
  },
  async userProfile(username: string) {
    const u = await data<PublicUser>('GET', `/users/${enc(username)}`);
    return applyFollowToUser(applyProfileToUser(u));
  },
  async recommendedCreators() {
    const list = await data<PublicUser[]>('GET', '/users/recommended');
    return list.map((u) => applyFollowToUser(applyProfileToUser(u)));
  },
  async followUser(username: string) {
    const res = await data<{ following: boolean; requested?: boolean; followStatus: 'none' | 'requested' | 'following'; followers: number }>(
      'POST',
      `/users/${enc(username)}/follow`,
    );
    if (isStatelessServer && currentViewerId) {
      const map = readFollowMap();
      map[username.toLowerCase()] = { isFollowing: res.followStatus === 'following', followers: res.followers };
      writeStorage(`pinterest:vf:${currentViewerId}`, map);
    }
    return res;
  },
  async unfollowUser(username: string) {
    const res = await data<{ following: boolean; requested?: boolean; followStatus: 'none' | 'requested' | 'following'; followers: number }>(
      'DELETE',
      `/users/${enc(username)}/follow`,
    );
    if (isStatelessServer && currentViewerId) {
      const map = readFollowMap();
      map[username.toLowerCase()] = { isFollowing: false, followers: res.followers };
      writeStorage(`pinterest:vf:${currentViewerId}`, map);
    }
    return res;
  },
  followRequests: () => data<{ incoming: FollowRequestItem[]; outgoing: FollowRequestItem[] }>('GET', '/follow-requests'),
  acceptFollowRequest: (id: string) => data<{ accepted: boolean; followers: number }>('POST', `/follow-requests/${enc(id)}/accept`),
  declineFollowRequest: (id: string) => data<{ declined: boolean }>('POST', `/follow-requests/${enc(id)}/decline`),
  async userFollowers(username: string) {
    const list = await data<PinCreator[]>('GET', `/users/${enc(username)}/followers`);
    return list.map((u) => applyFollowToUser(applyProfileToCreator(u) ?? u));
  },
  async userFollowing(username: string) {
    const list = await data<PinCreator[]>('GET', `/users/${enc(username)}/following`);
    return list.map((u) => applyFollowToUser(applyProfileToCreator(u) ?? u));
  },

  async me() {
    const res = await data<{ admin: Admin | null; user: User | null }>('GET', '/auth/me');
    setViewerId(res.user?.id ?? null);
    if (res.user) {
      return { ...res, user: applyProfileToUser(res.user) };
    }
    return res;
  },
  authProviders: () => data<{ googleEnabled: boolean; googleClientId: string | null }>('GET', '/auth/providers'),
  async register(body: {
    email: string;
    username: string;
    name: string;
    password: string;
    confirmPassword: string;
    interests?: string[];
    requireFollowApproval?: boolean;
  }) {
    const res = await data<{ user: User; admin: Admin | null }>('POST', '/auth/register', { body });
    setViewerId(res.user?.id ?? null);
    return res;
  },
  async login(body: { username?: string; identifier?: string; password: string; rememberMe?: boolean }) {
    const res = await data<{ admin: Admin | null; user: User | null }>('POST', '/auth/login', { body });
    setViewerId(res.user?.id ?? null);
    if (res.user) return { ...res, user: applyProfileToUser(res.user) };
    return res;
  },
  googleLogin: (credential: string) => data<{ admin: Admin | null; user: User | null }>('POST', '/auth/google', { body: { credential } }),
  forgotPassword: (email: string) => data<{ message: string; devResetToken?: string }>('POST', '/auth/forgot-password', { body: { email } }),
  resetPassword: (body: { token: string; password: string; confirmPassword: string }) =>
    data<{ message: string }>('POST', '/auth/reset-password', { body }),
  async logout() {
    setViewerId(null);
    return data<{ admin: null; user: null }>('POST', '/auth/logout');
  },

  upload(file: File, onProgress?: (percent: number) => void) {
    const body = new FormData();
    body.append('image', file);
    if (onProgress) return uploadWithProgress<{ url: string; width: number; height: number }>('/upload', body, onProgress);
    return data<{ url: string; width: number; height: number }>('POST', '/upload', { body });
  },
  uploadVideo(file: File, meta: { duration: number; width: number; height: number }, onProgress?: (percent: number) => void) {
    const body = new FormData();
    body.append('video', file);
    body.append('duration', String(Math.round(meta.duration)));
    body.append('width', String(Math.round(meta.width)));
    body.append('height', String(Math.round(meta.height)));
    return uploadWithProgress<{ url: string; width: number; height: number; duration: number; contentType: string; size: number }>(
      '/upload/video',
      body,
      onProgress,
    );
  },

  async collections(userId?: string) {
    const server = await data<Collection[]>('GET', '/collections', { query: { userId } });
    if (!isStatelessServer || !currentViewerId || (userId && userId !== currentViewerId)) return server;
    const deleted = new Set(readDeletedBoardIds());
    const local = readLocalBoards().filter((b) => !deleted.has(b.id));
    if (!local.length) {
      writeLocalBoards(server);
      return server;
    }
    const byId = new Map<string, Collection>();
    for (const b of local) byId.set(b.id, b);
    for (const b of server) {
      if (deleted.has(b.id)) continue;
      const existing = byId.get(b.id);
      if (existing) {
        const mergedIds = existing.projectIds.length >= b.projectIds.length
          ? [...new Set([...existing.projectIds, ...b.projectIds])]
          : [...new Set([...b.projectIds, ...existing.projectIds])];
        byId.set(b.id, { ...b, ...existing, projectIds: mergedIds });
      } else {
        byId.set(b.id, b);
      }
    }
    const merged = [...byId.values()];
    writeLocalBoards(merged);
    return merged;
  },
  async collection(id: string) {
    try {
      const b = await data<Collection>('GET', `/collections/${enc(id)}`);
      if (!isStatelessServer || !currentViewerId) return b;
      const local = readLocalBoards().find((x) => x.id === id);
      if (!local) return b;
      return { ...b, ...local, projectIds: [...new Set([...local.projectIds, ...b.projectIds])] };
    } catch (err) {
      if (isStatelessServer && err instanceof ApiRequestError && err.status === 404) {
        const local = readLocalBoards().find((x) => x.id === id);
        if (local) return local;
      }
      throw err;
    }
  },
  async createCollection(body: { name: string; description?: string; isPrivate?: boolean; coverUrl?: string | null; projectIds?: string[] }) {
    const created = await data<Collection>('POST', '/collections', { body });
    if (isStatelessServer && currentViewerId) {
      const boards = readLocalBoards().filter((b) => b.id !== created.id);
      writeLocalBoards([created, ...boards]);
      if (created.projectIds.length) {
        const saved = readLocalSavedIds() ?? [];
        writeLocalSavedIds([...created.projectIds, ...saved]);
      }
    }
    return created;
  },
  async updateCollection(
    id: string,
    body: Partial<Pick<Collection, 'name' | 'description' | 'isPrivate' | 'coverUrl' | 'projectIds'>>,
  ) {
    let updated: Collection;
    try {
      updated = await data<Collection>('PUT', `/collections/${enc(id)}`, { body });
    } catch (err) {
      const local = isStatelessServer ? readLocalBoards().find((b) => b.id === id) : undefined;
      if (local && err instanceof ApiRequestError && err.status === 404) {
        updated = { ...local, ...body, updatedAt: new Date().toISOString() };
      } else {
        throw err;
      }
    }
    if (isStatelessServer && currentViewerId) {
      const boards = readLocalBoards();
      const idx = boards.findIndex((b) => b.id === id);
      if (idx >= 0) boards[idx] = updated;
      else boards.unshift(updated);
      writeLocalBoards(boards);
    }
    return updated;
  },
  async deleteCollection(id: string) {
    if (isStatelessServer && currentViewerId) {
      addDeletedBoardId(id);
      writeLocalBoards(readLocalBoards().filter((b) => b.id !== id));
    }
    try {
      return await data<{ id: string }>('DELETE', `/collections/${enc(id)}`);
    } catch (err) {
      if (isStatelessServer && err instanceof ApiRequestError && err.status === 404) {
        return { id };
      }
      throw err;
    }
  },

  async savedPinIds() {
    const server = await data<string[]>('GET', '/saved');
    if (!isStatelessServer || !currentViewerId) return server;
    const local = readLocalSavedIds();
    if (!local) {
      writeLocalSavedIds(server);
      return server;
    }
    const merged = [...new Set([...local, ...server])];
    writeLocalSavedIds(merged);
    return merged;
  },
  async savePin(id: string, boardId?: string | null) {
    const res = await data<{ saved: boolean }>('POST', `/pins/${enc(id)}/save`, { body: { boardId } });
    addPinToLocalBoard(id, boardId);
    return res;
  },
  async unsavePin(id: string) {
    const res = await data<{ saved: boolean }>('DELETE', `/pins/${enc(id)}/save`);
    if (isStatelessServer && currentViewerId) {
      const saved = readLocalSavedIds() ?? [];
      writeLocalSavedIds(saved.filter((x) => x !== id));
      const boards = readLocalBoards().map((b) =>
        b.projectIds.includes(id) ? { ...b, projectIds: b.projectIds.filter((x) => x !== id) } : b,
      );
      writeLocalBoards(boards);
    }
    return res;
  },

  likePin: (id: string) => data<{ liked: boolean; likesCount: number }>('POST', `/pins/${enc(id)}/like`),
  unlikePin: (id: string) => data<{ liked: boolean; likesCount: number }>('DELETE', `/pins/${enc(id)}/like`),
  sharePin: (id: string, channel?: string) => data<{ sharesCount: number }>('POST', `/pins/${enc(id)}/share`, { body: { channel } }),

  async comments(projectId: string) {
    const list = await data<CommentItem[]>('GET', `/projects/${enc(projectId)}/comments`);
    return list.map((c) => ({ ...c, author: applyProfileToCreator(c.author) ?? c.author }));
  },
  addComment: (projectId: string, body: string, parentId?: string | null) =>
    data<CommentItem>('POST', `/projects/${enc(projectId)}/comments`, { body: { body, parentId } }),
  updateComment: (id: string, body: string) => data<CommentItem>('PUT', `/comments/${enc(id)}`, { body: { body } }),
  deleteComment: (id: string) => data<{ id: string }>('DELETE', `/comments/${enc(id)}`),

  notifications: () => request<NotificationItem[]>('GET', '/notifications').then((r) => ({ items: r.data, unread: r.meta?.unread ?? 0 })),
  markNotificationRead: (id: string) => data<{ id: string; read: boolean }>('PUT', `/notifications/${enc(id)}/read`),
  markAllNotificationsRead: () => data<{ ok: boolean }>('PUT', '/notifications/read-all'),

  reportContent: (body: { projectId?: string | null; commentId?: string | null; reason: string; details?: string }) =>
    data<{ id: string }>('POST', '/reports', { body }),

  sendMessage: (body: { name: string; email: string; body: string }) => data<{ id: string }>('POST', '/messages', { body }),
  messages: () => data<Message[]>('GET', '/messages'),
  readMessage: (id: string) => data<Message>('PUT', `/messages/${enc(id)}/read`),
  deleteMessage: (id: string) => data<{ id: string }>('DELETE', `/messages/${enc(id)}`),
};
