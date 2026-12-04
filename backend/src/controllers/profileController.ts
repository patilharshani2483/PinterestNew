import type { RequestHandler } from 'express';
import { profileService } from '../container.js';
import { currentUser } from '../middleware/session.js';
import { ok } from '../utils/apiResponse.js';

export const getProfile: RequestHandler = async (_req, res) => {
  ok(res, await profileService.get(currentUser(res)?.id ?? null));
};

export const updateProfile: RequestHandler = async (req, res) => {
  const user = currentUser(res)!;
  ok(res, await profileService.update(user.id, req.body));
};
