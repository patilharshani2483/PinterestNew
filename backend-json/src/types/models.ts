export interface ProjectImage {
  url: string;
  width: number;
  height: number;
  /** Dominant colour, painted while the image loads. */
  color: string;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  image: ProjectImage;
  /** Category slug. */
  category: string;
  tags: string[];
  websiteUrl: string | null;
  githubUrl: string | null;
  demoUrl: string | null;
  featured: boolean;
  /** Popularity signal used by the trending sort. */
  popularity: number;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  slug: string;
  name: string;
  coverProjectId: string;
}

export interface Collection {
  id: string;
  name: string;
  description: string;
  projectIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SocialLink {
  label: string;
  url: string;
}

export interface Profile {
  name: string;
  username: string;
  bio: string;
  avatarUrl: string | null;
  website: string | null;
  socials: SocialLink[];
  followers: number;
  following: number;
}

export interface Message {
  id: string;
  name: string;
  email: string;
  body: string;
  createdAt: string;
  read: boolean;
}
