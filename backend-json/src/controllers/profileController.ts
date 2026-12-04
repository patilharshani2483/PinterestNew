import type { RequestHandler } from 'express';
import { profileService } from '../container.js';
import { ok } from '../utils/apiResponse.js';

export const getProfile: RequestHandler = async (_req, res) => {
  ok(res, await profileService.get());
};
export const updateProfile: RequestHandler = async (req, res) => {
  ok(res, await profileService.update(req.body));
};
/** Reaching this handler means requireOwner accepted the key. */
export const verifyOwner: RequestHandler = (_req, res) => {
  ok(res, { owner: true });
};
