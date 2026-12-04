export interface Page<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; hasMore: boolean };
}

export function paginate<T>(all: T[], page: number, limit: number): Page<T> {
  const start = (page - 1) * limit;
  return {
    items: all.slice(start, start + limit),
    meta: { page, limit, total: all.length, hasMore: start + limit < all.length },
  };
}
