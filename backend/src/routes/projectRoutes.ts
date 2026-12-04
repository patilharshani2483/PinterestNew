import { Router } from 'express';
import * as c from '../controllers/projectController.js';
import { requireUser } from '../middleware/session.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { createProjectSchema, listProjectsQuery, relatedQuery, updateProjectSchema } from '../utils/schemas.js';

export const projectRoutes = Router();
projectRoutes.get('/projects', validateQuery(listProjectsQuery), c.listProjects);
projectRoutes.post('/projects', requireUser, validateBody(createProjectSchema), c.createProject);
projectRoutes.get('/projects/slug/:slug', c.getProjectBySlug);
projectRoutes.get('/projects/:id', c.getProject);
projectRoutes.put('/projects/:id', requireUser, validateBody(updateProjectSchema), c.updateProject);
projectRoutes.delete('/projects/:id', requireUser, c.deleteProject);
projectRoutes.get('/projects/:id/related', validateQuery(relatedQuery), c.relatedProjects);
projectRoutes.get('/categories', c.listCategories);
projectRoutes.get('/tags', c.listTags);
