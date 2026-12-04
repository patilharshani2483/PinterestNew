import type { RequestHandler } from 'express';
import { projectService } from '../container.js';
import { queryOf } from '../middleware/validate.js';
import { created, ok } from '../utils/apiResponse.js';
import type { ListProjectsQuery } from '../utils/schemas.js';

type WithId = RequestHandler<{ id: string }>;

export const listProjects: RequestHandler = async (_req, res) => {
  const { items, meta } = await projectService.list(queryOf<ListProjectsQuery>(res));
  ok(res, items, meta);
};
export const getProject: WithId = async (req, res) => {
  ok(res, await projectService.get(req.params.id));
};
export const relatedProjects: WithId = async (req, res) => {
  ok(res, await projectService.related(req.params.id, queryOf<{ limit: number }>(res).limit));
};
export const createProject: RequestHandler = async (req, res) => {
  created(res, await projectService.create(req.body));
};
export const updateProject: WithId = async (req, res) => {
  ok(res, await projectService.update(req.params.id, req.body));
};
export const deleteProject: WithId = async (req, res) => {
  await projectService.remove(req.params.id);
  ok(res, { id: req.params.id });
};
export const listCategories: RequestHandler = async (_req, res) => {
  ok(res, await projectService.listCategories());
};
export const listTags: RequestHandler = async (_req, res) => {
  ok(res, await projectService.popularTags());
};
