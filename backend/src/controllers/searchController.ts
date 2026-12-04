import type { RequestHandler } from 'express';
import { projectService } from '../container.js';
import { currentUser } from '../middleware/session.js';
import { queryOf } from '../middleware/validate.js';
import { ok } from '../utils/apiResponse.js';
import type { SearchQuery } from '../utils/schemas.js';

export const search: RequestHandler = async (_req, res) => {
  const { items, meta, profiles, boards, relatedTerms } = await projectService.search(queryOf<SearchQuery>(res), currentUser(res));
  ok(res, items, { ...meta, profiles, boards, relatedTerms });
};

export const suggestions: RequestHandler = async (_req, res) => {
  ok(res, await projectService.suggestions(queryOf<{ q: string }>(res).q));
};
