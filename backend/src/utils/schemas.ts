import { Buffer } from 'node:buffer';
import { z } from 'zod';
import { parseImageUrl } from './imageUrl.js';

export const MAX_IMAGES = 10;

const httpUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      return ['http:', 'https:'].includes(new URL(v).protocol);
    } catch {
      return false;
    }
  }, 'Must be a valid http(s) URL');

/** Empty string and null both mean "not set". */
const optionalUrl = z.preprocess((v) => (v === '' ? null : v), httpUrl.nullable());

const mediaUrl = z.string().max(500).refine((v) => parseImageUrl(v) !== null, 'Must be a file uploaded through /api/upload');

/** Size is accepted for compatibility, but the stored size always comes from the file. */
const image = z.object({
  url: mediaUrl,
  width: z.number().optional(),
  height: z.number().optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
});

const video = z.object({
  url: mediaUrl,
  width: z.number().optional(),
  height: z.number().optional(),
  duration: z.number().min(0).max(3600).optional(),
});

const projectFields = {
  title: z.string().trim().min(1, 'Title is required').max(100),
  description: z.string().trim().max(2000),
  mediaType: z.enum(['image', 'video']).optional(),
  image: image.optional(),
  /** Complete, ordered list; the first is the cover. Wins over `image`. */
  images: z.array(image).min(1, 'Add at least one image').max(MAX_IMAGES).optional(),
  video: video.nullable().optional(),
  category: z.string().min(1, 'Choose a category'),
  tags: z
    .array(z.string().trim().min(1).max(30))
    .max(12)
    .transform((tags) => [...new Map(tags.map((t) => [t.toLowerCase(), t])).values()]),
  websiteUrl: optionalUrl,
  githubUrl: optionalUrl,
  demoUrl: optionalUrl,
  price: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(40).nullable()),
  featured: z.boolean(),
  isPrivate: z.boolean().optional(),
  boardId: z.string().max(100).nullable().optional(),
};

export const createProjectSchema = z
  .object({
    ...projectFields,
    description: projectFields.description.default(''),
    mediaType: z.enum(['image', 'video']).default('image'),
    tags: projectFields.tags.default([]),
    websiteUrl: optionalUrl.default(null),
    githubUrl: optionalUrl.default(null),
    demoUrl: optionalUrl.default(null),
    price: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(40).nullable()).default(null),
    featured: projectFields.featured.default(false),
    isPrivate: z.boolean().default(false),
  })
  .refine((p) => p.image || p.images, { message: 'Add a cover image', path: ['image'] })
  .refine((p) => p.mediaType !== 'video' || Boolean(p.video?.url), { message: 'Upload a video file', path: ['video'] });

export const updateProjectSchema = z.object(projectFields).partial();

const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(100).default(12);

export const listProjectsQuery = z.object({
  page,
  limit,
  category: z.string().max(60).optional(),
  tag: z.string().max(60).optional(),
  featured: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  sort: z.enum(['recent', 'oldest', 'trending', 'title']).optional(),
  feed: z.enum(['for-you', 'following', 'explore', 'trending']).optional(),
  mediaType: z.enum(['image', 'video']).optional(),
  userId: z.string().max(100).optional(),
  username: z.string().max(60).optional(),
  q: z.string().trim().max(100).optional(),
  ids: z.string().max(8000).transform((v) => v.split(',').filter(Boolean)).optional(),
});

export const searchQuery = z.object({
  q: z.string().trim().max(100).default(''),
  category: z.string().max(60).optional(),
  type: z.enum(['all', 'images', 'videos', 'profiles', 'boards']).default('all'),
  page,
  limit,
});
export const suggestionsQuery = z.object({ q: z.string().trim().max(100).default('') });
export const relatedQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(18) });

export const createCollectionSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(50),
  description: z.string().trim().max(300).default(''),
  isPrivate: z.boolean().default(false),
  coverUrl: mediaUrl.nullable().optional(),
  projectIds: z.array(z.string()).max(1000).default([]),
});

export const updateCollectionSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(50).optional(),
  description: z.string().trim().max(300).optional(),
  isPrivate: z.boolean().optional(),
  coverUrl: mediaUrl.nullable().optional(),
  projectIds: z.array(z.string()).max(1000).optional(),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(60),
    username: z.string().trim().regex(/^[a-z0-9_.-]{2,30}$/i, 'Use 2-30 letters, numbers, dots, dashes or underscores'),
    bio: z.string().trim().max(500),
    avatarUrl: mediaUrl.nullable(),
    coverUrl: mediaUrl.nullable(),
    website: optionalUrl,
    socials: z.array(z.object({ label: z.string().trim().min(1).max(30), url: httpUrl })).max(8),
    interests: z.array(z.string().trim().min(1).max(40)).max(15),
    requireFollowApproval: z.boolean(),
  })
  .partial();

export const createMessageSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60),
  email: z.email('Enter a valid email').max(120),
  body: z.string().trim().min(1, 'Write a message').max(2000),
});

export const registerSchema = z
  .object({
    email: z.email('Enter a valid email').max(120),
    username: z.string().trim().regex(/^[a-z0-9_.-]{2,30}$/i, 'Use 2-30 letters, numbers, dots, dashes or underscores'),
    name: z.string().trim().min(1, 'Display name is required').max(60),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .refine((v) => Buffer.byteLength(v) <= 72, 'Passwords can be at most 72 bytes'),
    confirmPassword: z.string().min(1, 'Confirm your password'),
    interests: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
    requireFollowApproval: z.boolean().default(false),
  })
  .refine((d) => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });

export const loginSchema = z
  .object({
    username: z.string().trim().max(120).optional(),
    identifier: z.string().trim().max(120).optional(),
    email: z.string().trim().max(120).optional(),
    // bcrypt only reads the first 72 bytes, so anything longer is refused instead of silently cut.
    password: z.string().min(1, 'Enter your password').refine((v) => Buffer.byteLength(v) <= 72, 'Passwords can be at most 72 bytes'),
    rememberMe: z.boolean().default(true),
  })
  .transform((d) => ({
    identifier: (d.identifier || d.email || d.username || '').trim(),
    password: d.password,
    rememberMe: d.rememberMe,
  }))
  .refine((d) => d.identifier.length > 0, { message: 'Enter your email or username', path: ['username'] });

export const forgotPasswordSchema = z.object({
  email: z.email('Enter a valid email').max(120),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(10, 'Invalid reset token').max(200),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .refine((v) => Buffer.byteLength(v) <= 72, 'Passwords can be at most 72 bytes'),
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((d) => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });

export const googleAuthSchema = z.object({
  credential: z.string().min(10).max(4000),
});

export const imageFormSchema = z.object({
  projectId: z.string().max(100).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
});

export const videoFormSchema = z.object({
  projectId: z.string().max(100).optional(),
  duration: z.coerce.number().int().min(0).max(3600).default(0),
  width: z.coerce.number().int().min(0).max(8000).default(0),
  height: z.coerce.number().int().min(0).max(8000).default(0),
});

export const savePinSchema = z.object({
  boardId: z.string().max(100).nullable().optional(),
});

export const sharePinSchema = z
  .object({
    channel: z.enum(['whatsapp', 'copy', 'facebook', 'telegram', 'x', 'linkedin', 'email', 'native']).optional(),
  })
  .optional()
  .default({});

export const createCommentSchema = z.object({
  body: z.string().trim().min(1, 'Write a comment').max(1000),
  parentId: z.string().max(100).nullable().optional(),
});

export const updateCommentSchema = z.object({
  body: z.string().trim().min(1, 'Write a comment').max(1000),
});

export const searchHistorySchema = z.object({
  query: z.string().trim().min(1).max(100),
});

export const createReportSchema = z
  .object({
    projectId: z.string().max(100).nullable().optional(),
    commentId: z.string().max(100).nullable().optional(),
    reason: z.string().trim().min(1, 'Select a reason').max(100),
    details: z.string().trim().max(1000).default(''),
  })
  .refine((r) => Boolean(r.projectId || r.commentId), { message: 'Specify what you are reporting', path: ['reason'] });

export type CreateProjectInput = z.output<typeof createProjectSchema>;
export type UpdateProjectInput = z.output<typeof updateProjectSchema>;
export type ListProjectsQuery = z.output<typeof listProjectsQuery>;
export type SearchQuery = z.output<typeof searchQuery>;
export type CreateCollectionInput = z.output<typeof createCollectionSchema>;
export type UpdateCollectionInput = z.output<typeof updateCollectionSchema>;
export type UpdateProfileInput = z.output<typeof updateProfileSchema>;
export type CreateMessageInput = z.output<typeof createMessageSchema>;
export type RegisterInput = z.output<typeof registerSchema>;
export type LoginInput = z.output<typeof loginSchema>;
export type ForgotPasswordInput = z.output<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.output<typeof resetPasswordSchema>;
export type ImageFormInput = z.output<typeof imageFormSchema>;
export type VideoFormInput = z.output<typeof videoFormSchema>;
