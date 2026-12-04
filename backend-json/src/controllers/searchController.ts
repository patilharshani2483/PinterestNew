import type { RequestHandler } from 'express';
import { searchService } from '../container.js';
import { queryOf } from '../middleware/validate.js';
import { ok } from '../utils/apiResponse.js';
import type { SearchQuery } from '../utils/schemas.js';

export const search: RequestHandler = async (_req, res) => {
  const { items, meta } = await searchService.search(queryOf<SearchQuery>(res));
  ok(res, items, meta);
};
export const suggestions: RequestHandler = async (_req, res) => {
  ok(res, await searchService.suggestions(queryOf<{ q: string }>(res).q));
};
