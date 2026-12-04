export interface ProjectImage {
  id: string;
  url: string;
  width: number;
  height: number;
  /** Dominant colour, painted while the image loads. */
  color: string;
}

export interface PinVideo {
  id?: string;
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
  userId: string | null;
  creator: PinCreator | null;
  title: string;
  description: string;
  mediaType: 'image' | 'video';
  /** The cover: always the same as images[0]. */
  image: ProjectImage;
  images: ProjectImage[];
  video: PinVideo | null;
  /** Category slug. */
  category: string;
  tags: string[];
  websiteUrl: string | null;
  githubUrl: string | null;
  demoUrl: string | null;
  price: string | null;
  featured: boolean;
  isPrivate: boolean;
  /** Popularity signal used by the trending sort. */
  popularity: number;
  likesCount: number;
  savesCount: number;
  commentsCount: number;
  sharesCount: number;
  likedByMe?: boolean;
  savedByMe?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A project_images row. */
export interface ImageRecord {
  id: string;
  projectId: string | null;
  storage: 'r2' | 'static';
  objectKey: string;
  contentType: string;
  sizeBytes: number;
  width: number;
  height: number;
  color: string;
  position: number;
}

/** A pin_videos row. */
export interface VideoRecord {
  id: string;
  projectId: string | null;
  storage: 'r2' | 'static';
  objectKey: string;
  contentType: string;
  sizeBytes: number;
  duration: number;
  width: number;
  height: number;
}

export interface CategorySummary {
  slug: string;
  name: string;
  count: number;
  image: Omit<ProjectImage, 'id'> | null;
}

export interface Tag {
  name: string;
  count: number;
}

export interface Collection {
  id: string;
  userId: string;
  creator?: PinCreator | null;
  name: string;
  description: string;
  isPrivate: boolean;
  coverUrl: string | null;
  coverImageId?: string | null;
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

export type ProfilePatch = Partial<Pick<Profile, 'name' | 'username' | 'bio' | 'website' | 'socials' | 'interests' | 'requireFollowApproval'>> & {
  avatarImageId?: string | null;
  coverImageId?: string | null;
};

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
  requireFollowApproval: boolean;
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

export interface ReportItem {
  id: string;
  reporterId: string | null;
  projectId: string | null;
  commentId: string | null;
  reason: string;
  details: string;
  status: 'open' | 'reviewed' | 'dismissed';
  createdAt: string;
}

export interface Message {
  id: string;
  name: string;
  email: string;
  body: string;
  createdAt: string;
  read: boolean;
}

export interface Admin {
  id: string;
  username: string;
}
