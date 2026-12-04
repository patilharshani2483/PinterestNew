import { Router } from 'express';
import * as c from '../controllers/profileController.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { requireOwner } from '../middleware/requireOwner.js';
import { validateBody } from '../middleware/validate.js';
import { updateProfileSchema } from '../utils/schemas.js';

export const profileRoutes = Router();
profileRoutes.get('/profile', c.getProfile);
profileRoutes.put('/profile', requireOwner, validateBody(updateProfileSchema), c.updateProfile);
profileRoutes.post('/owner/verify', rateLimit(20, 60_000), requireOwner, c.verifyOwner);
