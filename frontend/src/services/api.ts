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
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    if (res.status === 401 && !path.startsWith('/auth/')) dispatchEvent(new Event(SESSION_ENDED));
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

export const api = {
  projects: (q: ProjectQuery = {}) => paged<Project>('/projects', { ...q }),
  project: (id: string) => data<Project>('GET', `/projects/${enc(id)}`),
  related: (id: string) => data<Project[]>('GET', `/projects/${enc(id)}/related`),
  createProject: (body: ProjectInput) => data<Project>('POST', '/projects', { body }),
  updateProject: (id: string, body: Partial<ProjectInput>) => data<Project>('PUT', `/projects/${enc(id)}`, { body }),
  deleteProject: (id: string) => data<{ id: string }>('DELETE', `/projects/${enc(id)}`),
  async projectsByIds(ids: string[]) {
    const all: Project[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      all.push(...(await paged<Project>('/projects', { ids: ids.slice(i, i + 100).join(','), limit: 100 })).items);
    }
    return all;
  },

  categories: () => data<Category[]>('GET', '/categories'),
  tags: () => data<Tag[]>('GET', '/tags'),
  search: (q: string, category: string | undefined, page: number, limit: number, type: SearchType = 'all') =>
    paged<Project>('/search', { q, category, type, page, limit }),
  suggestions: (q: string) => data<Suggestions>('GET', '/search/suggestions', { query: { q } }),

  searchHistory: () => data<SearchHistoryItem[]>('GET', '/search/history'),
  addSearchHistory: (query: string) => data<SearchHistoryItem[]>('POST', '/search/history', { body: { query } }),
  deleteSearchHistoryItem: (id: string) => data<{ ok: boolean }>('DELETE', `/search/history/${enc(id)}`),
  clearSearchHistory: () => data<{ ok: boolean }>('DELETE', '/search/history'),

  profile: () => data<Profile>('GET', '/profile'),
  updateProfile: (body: Partial<ProfileInput>) => data<Profile>('PUT', '/profile', { body }),
  userProfile: (username: string) => data<PublicUser>('GET', `/users/${enc(username)}`),
  recommendedCreators: () => data<PublicUser[]>('GET', '/users/recommended'),
  followUser: (username: string) =>
    data<{ following: boolean; requested?: boolean; followStatus: 'none' | 'requested' | 'following'; followers: number }>(
      'POST',
      `/users/${enc(username)}/follow`,
    ),
  unfollowUser: (username: string) =>
    data<{ following: boolean; requested?: boolean; followStatus: 'none' | 'requested' | 'following'; followers: number }>(
      'DELETE',
      `/users/${enc(username)}/follow`,
    ),
  followRequests: () => data<{ incoming: FollowRequestItem[]; outgoing: FollowRequestItem[] }>('GET', '/follow-requests'),
  acceptFollowRequest: (id: string) => data<{ accepted: boolean; followers: number }>('POST', `/follow-requests/${enc(id)}/accept`),
  declineFollowRequest: (id: string) => data<{ declined: boolean }>('POST', `/follow-requests/${enc(id)}/decline`),
  userFollowers: (username: string) => data<PinCreator[]>('GET', `/users/${enc(username)}/followers`),
  userFollowing: (username: string) => data<PinCreator[]>('GET', `/users/${enc(username)}/following`),

  me: () => data<{ admin: Admin | null; user: User | null }>('GET', '/auth/me'),
  authProviders: () => data<{ googleEnabled: boolean; googleClientId: string | null }>('GET', '/auth/providers'),
  register: (body: {
    email: string;
    username: string;
    name: string;
    password: string;
    confirmPassword: string;
    interests?: string[];
    requireFollowApproval?: boolean;
  }) => data<{ user: User; admin: Admin | null }>('POST', '/auth/register', { body }),
  login: (body: { username?: string; identifier?: string; password: string; rememberMe?: boolean }) =>
    data<{ admin: Admin | null; user: User | null }>('POST', '/auth/login', { body }),
  googleLogin: (credential: string) => data<{ admin: Admin | null; user: User | null }>('POST', '/auth/google', { body: { credential } }),
  forgotPassword: (email: string) => data<{ message: string; devResetToken?: string }>('POST', '/auth/forgot-password', { body: { email } }),
  resetPassword: (body: { token: string; password: string; confirmPassword: string }) =>
    data<{ message: string }>('POST', '/auth/reset-password', { body }),
  logout: () => data<{ admin: null; user: null }>('POST', '/auth/logout'),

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

  collections: (userId?: string) => data<Collection[]>('GET', '/collections', { query: { userId } }),
  collection: (id: string) => data<Collection>('GET', `/collections/${enc(id)}`),
  createCollection: (body: { name: string; description?: string; isPrivate?: boolean; coverUrl?: string | null; projectIds?: string[] }) =>
    data<Collection>('POST', '/collections', { body }),
  updateCollection: (
    id: string,
    body: Partial<Pick<Collection, 'name' | 'description' | 'isPrivate' | 'coverUrl' | 'projectIds'>>,
  ) => data<Collection>('PUT', `/collections/${enc(id)}`, { body }),
  deleteCollection: (id: string) => data<{ id: string }>('DELETE', `/collections/${enc(id)}`),

  savedPinIds: () => data<string[]>('GET', '/saved'),
  savePin: (id: string, boardId?: string | null) => data<{ saved: boolean }>('POST', `/pins/${enc(id)}/save`, { body: { boardId } }),
  unsavePin: (id: string) => data<{ saved: boolean }>('DELETE', `/pins/${enc(id)}/save`),

  likePin: (id: string) => data<{ liked: boolean; likesCount: number }>('POST', `/pins/${enc(id)}/like`),
  unlikePin: (id: string) => data<{ liked: boolean; likesCount: number }>('DELETE', `/pins/${enc(id)}/like`),
  sharePin: (id: string, channel?: string) => data<{ sharesCount: number }>('POST', `/pins/${enc(id)}/share`, { body: { channel } }),

  comments: (projectId: string) => data<CommentItem[]>('GET', `/projects/${enc(projectId)}/comments`),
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
