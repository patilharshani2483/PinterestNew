import type { RequestHandler } from 'express';
import { collectionService } from '../container.js';
import { created, ok } from '../utils/apiResponse.js';

type WithId = RequestHandler<{ id: string }>;

export const listCollections: RequestHandler = async (_req, res) => {
  ok(res, await collectionService.list());
};
export const createCollection: RequestHandler = async (req, res) => {
  created(res, await collectionService.create(req.body));
};
export const updateCollection: WithId = async (req, res) => {
  ok(res, await collectionService.update(req.params.id, req.body));
};
export const deleteCollection: WithId = async (req, res) => {
  await collectionService.remove(req.params.id);
  ok(res, { id: req.params.id });
};
