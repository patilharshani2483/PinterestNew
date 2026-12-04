import type { Collection } from '@/types';
import { api } from './api';

export interface CollectionRepository {
  list(userId?: string): Promise<Collection[]>;
  create(input: { name: string; description?: string; isPrivate?: boolean; projectIds?: string[] }): Promise<Collection>;
  update(
    id: string,
    patch: Partial<Pick<Collection, 'name' | 'description' | 'isPrivate' | 'coverUrl' | 'projectIds'>>,
  ): Promise<Collection>;
  remove(id: string): Promise<void>;
}

export const apiCollections: CollectionRepository = {
  list: api.collections,
  create: (input) => api.createCollection(input),
  update: api.updateCollection,
  remove: async (id) => void (await api.deleteCollection(id)),
};
