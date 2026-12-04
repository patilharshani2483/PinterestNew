import type { Category, Profile } from '../types/models.js';

/**
 * Storage contracts. Services depend only on these, so swapping JSON files for a
 * database means adding new implementations and changing container.ts.
 */
export interface Repository<T extends { id: string }> {
  findAll(): Promise<T[]>;
  findById(id: string): Promise<T | null>;
  insert(item: T): Promise<T>;
  update(id: string, patch: Partial<T>): Promise<T | null>;
  remove(id: string): Promise<boolean>;
}

export interface ProfileRepository {
  get(): Promise<Profile>;
  update(patch: Partial<Profile>): Promise<Profile>;
}

export interface CategoryRepository {
  findAll(): Promise<Category[]>;
}
