export interface ProjectImage {
  id?: string;
  url: string;
  width: number;
  height: number;
  color: string;
}

export interface PinVideo {
  url: string;
  contentType: string;
  sizeBytes: number;
  duration: number;
  width: number;
  height: number;
}

export interface PinCreator {
  id: string;
  username: string;
  name: string;
  avatarUrl: string | null;
  isFollowing?: boolean;
  followStatus?: 'none' | 'requested' | 'following';
}

export interface Project {
  id: string;
  slug: string;
  userId?: string | null;
  creator?: PinCreator | null;
  title: string;
  description: string;
  mediaType?: 'image' | 'video';
  /** The cover, always images[0]. */
  image: ProjectImage;
  images: ProjectImage[];
  video?: PinVideo | null;
  category: string;
  tags: string[];
  websiteUrl: string | null;
  githubUrl: string | null;
  demoUrl: string | null;
  price?: string | null;
  featured: boolean;
  isPrivate?: boolean;
  popularity: number;
  likesCount?: number;
  savesCount?: number;
  commentsCount?: number;
  sharesCount?: number;
  likedByMe?: boolean;
  savedByMe?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ProjectInput = Pick<
  Project,
  'title' | 'description' | 'image' | 'category' | 'tags' | 'websiteUrl' | 'githubUrl' | 'demoUrl' | 'featured'
> & {
  price?: string | null;
  mediaType?: 'image' | 'video';
  video?: { url: string; width?: number; height?: number; duration?: number } | null;
  isPrivate?: boolean;
  boardId?: string | null;
};

export interface Category {
  slug: string;
  name: string;
  count: number;
  image: ProjectImage | null;
}

export interface Tag {
  name: string;
  count: number;
}

export interface Collection {
  id: string;
  userId?: string;
  creator?: PinCreator | null;
  name: string;
  description: string;
  isPrivate?: boolean;
  coverUrl?: string | null;
  projectIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SocialLink {
  label: string;
  url: string;
}

export interface Profile {
  id?: string;
  name: string;
  username: string;
  bio: string;
  avatarUrl: string | null;
  coverUrl?: string | null;
  website: string | null;
  socials: SocialLink[];
  interests?: string[];
  requireFollowApproval?: boolean;
  followers: number;
  following: number;
  isFollowing?: boolean;
  followStatus?: 'none' | 'requested' | 'following';
}

export type ProfileInput = Omit<Profile, 'id' | 'followers' | 'following' | 'isFollowing' | 'followStatus'>;

export interface User {
  id: string;
  email: string;
  username: string;
  name: string;
  role: 'user' | 'admin';
  bio: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  website: string | null;
  socials: SocialLink[];
  interests: string[];
  requireFollowApproval?: boolean;
  followers: number;
  following: number;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  username: string;
  name: string;
  bio: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  website: string | null;
  socials: SocialLink[];
  requireFollowApproval?: boolean;
  followers: number;
  following: number;
  isFollowing?: boolean;
  followStatus?: 'none' | 'requested' | 'following';
  pinsCount?: number;
  boardsCount?: number;
}

export interface FollowRequestItem {
  id: string;
  requesterId: string;
  targetId: string;
  status: 'pending' | 'accepted' | 'declined';
  requester: PinCreator;
  target: PinCreator;
  createdAt: string;
}

export interface Admin {
  id: string;
  username: string;
}

export interface CommentItem {
  id: string;
  projectId: string;
  userId: string;
  parentId: string | null;
  body: string;
  author: PinCreator;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  actorId: string | null;
  actor: PinCreator | null;
  type: 'follow' | 'follow_request' | 'follow_accepted' | 'comment' | 'reply' | 'like' | 'save' | 'system';
  projectId: string | null;
  project: { id: string; title: string; image: ProjectImage } | null;
  commentId: string | null;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface SearchHistoryItem {
  id: string;
  query: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  name: string;
  email: string;
  body: string;
  createdAt: string;
  read: boolean;
}

export interface Suggestions {
  popular: string[];
  terms: string[];
  projects: (Pick<Project, 'id' | 'title' | 'image'> & { mediaType?: 'image' | 'video' })[];
  categories: Category[];
  profiles?: PinCreator[];
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
  profiles?: PublicUser[];
  boards?: Collection[];
  relatedTerms?: string[];
  unread?: number;
}

export interface Paged<T> {
  items: T[];
  meta: PageMeta;
}
