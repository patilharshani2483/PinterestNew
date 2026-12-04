import { z } from 'zod';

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

const mediaUrl = z.string().regex(/^\/(uploads|media)\/[\w.-]+$/, 'Must be an image uploaded through /api/upload');

const projectFields = {
  title: z.string().trim().min(1, 'Title is required').max(100),
  description: z.string().trim().max(2000),
  image: z.object({
    url: mediaUrl,
    width: z.number().int().positive().max(20000),
    height: z.number().int().positive().max(20000),
    color: z.string().regex(/^#[0-9a-f]{6}$/i).default('#e9e9e9'),
  }),
  category: z.string().min(1, 'Choose a category'),
  tags: z
    .array(z.string().trim().min(1).max(30))
    .max(12)
    .transform((tags) => [...new Map(tags.map((t) => [t.toLowerCase(), t])).values()]),
  websiteUrl: optionalUrl,
  githubUrl: optionalUrl,
  demoUrl: optionalUrl,
  featured: z.boolean(),
};

export const createProjectSchema = z.object({
  ...projectFields,
  description: projectFields.description.default(''),
  tags: projectFields.tags.default([]),
  websiteUrl: optionalUrl.default(null),
  githubUrl: optionalUrl.default(null),
  demoUrl: optionalUrl.default(null),
  featured: projectFields.featured.default(false),
});
export const updateProjectSchema = z.object(projectFields).partial();

const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(100).default(12);

export const listProjectsQuery = z.object({
  page,
  limit,
  category: z.string().max(60).optional(),
  tag: z.string().max(60).optional(),
  featured: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  sort: z.enum(['recent', 'trending']).default('recent'),
  ids: z.string().max(8000).transform((v) => v.split(',').filter(Boolean)).optional(),
});
export const searchQuery = z.object({
  q: z.string().trim().max(100).default(''),
  category: z.string().max(60).optional(),
  page,
  limit,
});
export const suggestionsQuery = z.object({ q: z.string().trim().max(100).default('') });
export const relatedQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(18) });

export const createCollectionSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(50),
  description: z.string().trim().max(300).default(''),
  projectIds: z.array(z.string()).max(1000).default([]),
});
export const updateCollectionSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(50).optional(),
  description: z.string().trim().max(300).optional(),
  projectIds: z.array(z.string()).max(1000).optional(),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(60),
    username: z.string().trim().regex(/^[a-z0-9_.-]{2,30}$/i, 'Use 2-30 letters, numbers, dots, dashes or underscores'),
    bio: z.string().trim().max(500),
    avatarUrl: mediaUrl.nullable(),
    website: optionalUrl,
    socials: z.array(z.object({ label: z.string().trim().min(1).max(30), url: httpUrl })).max(8),
  })
  .partial();

export const createMessageSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60),
  email: z.email('Enter a valid email').max(120),
  body: z.string().trim().min(1, 'Write a message').max(2000),
});

export type CreateProjectInput = z.output<typeof createProjectSchema>;
export type UpdateProjectInput = z.output<typeof updateProjectSchema>;
export type ListProjectsQuery = z.output<typeof listProjectsQuery>;
export type SearchQuery = z.output<typeof searchQuery>;
export type CreateCollectionInput = z.output<typeof createCollectionSchema>;
export type UpdateCollectionInput = z.output<typeof updateCollectionSchema>;
export type UpdateProfileInput = z.output<typeof updateProfileSchema>;
export type CreateMessageInput = z.output<typeof createMessageSchema>;
