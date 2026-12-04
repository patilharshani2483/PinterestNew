import type { RequestHandler } from 'express';
import { projectService } from '../container.js';
import { currentAdmin, currentUser } from '../middleware/session.js';
import { queryOf } from '../middleware/validate.js';
import { created, ok } from '../utils/apiResponse.js';
import type { ListProjectsQuery } from '../utils/schemas.js';

type WithId = RequestHandler<{ id: string }>;

export const listProjects: RequestHandler = async (_req, res) => {
  const { items, meta } = await projectService.list(queryOf<ListProjectsQuery>(res), currentUser(res));
  ok(res, items, meta);
};

export const getProject: WithId = async (req, res) => {
  ok(res, await projectService.get(req.params.id, currentUser(res)?.id));
};

export const getProjectBySlug: RequestHandler<{ slug: string }> = async (req, res) => {
  ok(res, await projectService.getBySlug(req.params.slug, currentUser(res)?.id));
};

export const relatedProjects: WithId = async (req, res) => {
  ok(res, await projectService.related(req.params.id, queryOf<{ limit: number }>(res).limit, currentUser(res)?.id));
};

export const createProject: RequestHandler = async (req, res) => {
  const user = currentUser(res)!;
  created(res, await projectService.create(user.id, req.body));
};

export const updateProject: WithId = async (req, res) => {
  const user = currentUser(res)!;
  const isAdmin = Boolean(currentAdmin(res) || user.role === 'admin');
  ok(res, await projectService.update(req.params.id, { id: user.id, isAdmin }, req.body));
};

export const deleteProject: WithId = async (req, res) => {
  const user = currentUser(res)!;
  const isAdmin = Boolean(currentAdmin(res) || user.role === 'admin');
  await projectService.remove(req.params.id, { id: user.id, isAdmin });
  ok(res, { id: req.params.id });
};

export const listCategories: RequestHandler = async (_req, res) => {
  ok(res, await projectService.listCategories());
};

export const listTags: RequestHandler = async (_req, res) => {
  ok(res, await projectService.popularTags());
};
