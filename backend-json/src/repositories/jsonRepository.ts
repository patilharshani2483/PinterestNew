import type { Category, Profile } from '../types/models.js';
import type { CategoryRepository, ProfileRepository, Repository } from './types.js';
import { JsonFileStore } from './jsonFileStore.js';

export class JsonRepository<T extends { id: string }> implements Repository<T> {
  constructor(private readonly store: JsonFileStore<T[]>) {}

  findAll() {
    return this.store.read();
  }

  async findById(id: string) {
    return (await this.store.read()).find((item) => item.id === id) ?? null;
  }

  insert(item: T) {
    return this.store.mutate((all) => ({ next: [item, ...all], result: item }));
  }

  update(id: string, patch: Partial<T>) {
    return this.store.mutate<T | null>((all) => {
      const current = all.find((item) => item.id === id);
      if (!current) return { next: all, result: null };
      const updated = { ...current, ...patch, id };
      return { next: all.map((item) => (item.id === id ? updated : item)), result: updated };
    });
  }

  remove(id: string) {
    return this.store.mutate((all) => {
      const next = all.filter((item) => item.id !== id);
      return { next, result: next.length < all.length };
    });
  }
}

export class JsonProfileRepository implements ProfileRepository {
  constructor(private readonly store: JsonFileStore<Profile>) {}

  get() {
    return this.store.read();
  }

  update(patch: Partial<Profile>) {
    return this.store.mutate((current) => {
      const next = { ...current, ...patch };
      return { next, result: next };
    });
  }
}

export class JsonCategoryRepository implements CategoryRepository {
  constructor(private readonly store: JsonFileStore<Category[]>) {}

  findAll() {
    return this.store.read();
  }
}
