import type { RequestHandler } from 'express';
import { collectionService } from '../container.js';
import { currentAdmin, currentUser } from '../middleware/session.js';
import { created, ok } from '../utils/apiResponse.js';

type WithId = RequestHandler<{ id: string }>;

export const listCollections: RequestHandler = async (req, res) => {
  const viewerId = currentUser(res)?.id ?? null;
  const ownerUserId = typeof req.query.userId === 'string' && req.query.userId ? req.query.userId : undefined;
  ok(res, await collectionService.list(viewerId, ownerUserId));
};

export const getCollection: WithId = async (req, res) => {
  ok(res, await collectionService.getForViewer(req.params.id, currentUser(res)?.id ?? null));
};

export const createCollection: RequestHandler = async (req, res) => {
  const user = currentUser(res)!;
  created(res, await collectionService.create(user.id, req.body));
};

export const updateCollection: WithId = async (req, res) => {
  const user = currentUser(res)!;
  const isAdmin = Boolean(currentAdmin(res) || user.role === 'admin');
  ok(res, await collectionService.update(req.params.id, { id: user.id, isAdmin }, req.body));
};

export const deleteCollection: WithId = async (req, res) => {
  const user = currentUser(res)!;
  const isAdmin = Boolean(currentAdmin(res) || user.role === 'admin');
  await collectionService.remove(req.params.id, { id: user.id, isAdmin });
  ok(res, { id: req.params.id });
};
