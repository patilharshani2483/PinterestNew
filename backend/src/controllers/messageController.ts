import type { RequestHandler } from 'express';
import { messageService } from '../container.js';
import { created, ok } from '../utils/apiResponse.js';

type WithId = RequestHandler<{ id: string }>;

export const listMessages: RequestHandler = async (_req, res) => {
  ok(res, await messageService.list());
};
export const createMessage: RequestHandler = async (req, res) => {
  created(res, await messageService.create(req.body));
};
export const markMessageRead: WithId = async (req, res) => {
  ok(res, await messageService.markRead(req.params.id));
};
export const deleteMessage: WithId = async (req, res) => {
  await messageService.remove(req.params.id);
  ok(res, { id: req.params.id });
};
