import path from 'node:path';
import { env } from './config/env.js';
import { JsonFileStore } from './repositories/jsonFileStore.js';
import { JsonCategoryRepository, JsonProfileRepository, JsonRepository } from './repositories/jsonRepository.js';
import { CollectionService } from './services/collectionService.js';
import { MessageService } from './services/messageService.js';
import { ProfileService } from './services/profileService.js';
import { ProjectService } from './services/projectService.js';
import { SearchService } from './services/searchService.js';
import { UploadService } from './services/uploadService.js';
import type { Category, Collection, Message, Profile, Project } from './types/models.js';

/** Composition root: the only place that knows which storage implementation is in use. */
function store<T>(name: string, fallback: T, seeded = true) {
  return new JsonFileStore<T>(
    path.join(env.dataDir, `${name}.json`),
    seeded ? path.join(env.seedDir, `${name}.json`) : null,
    fallback,
  );
}

export const mediaDir = path.join(env.seedDir, 'images');

const projects = new JsonRepository<Project>(store<Project[]>('projects', []));
const collections = new JsonRepository<Collection>(store<Collection[]>('collections', []));
const messages = new JsonRepository<Message>(store<Message[]>('messages', [], false));
const categories = new JsonCategoryRepository(store<Category[]>('categories', []));
const profile = new JsonProfileRepository(store<Profile>('profile', {} as Profile));

export const uploadService = new UploadService(env.uploadsDir, mediaDir);
export const projectService = new ProjectService(projects, categories, collections, uploadService);
export const searchService = new SearchService(projects, categories, projectService);
export const collectionService = new CollectionService(collections, projects);
export const profileService = new ProfileService(profile, uploadService);
export const messageService = new MessageService(messages);
