import { Router } from 'express';
import * as c from '../controllers/profileController.js';
import { requireUser } from '../middleware/session.js';
import { validateBody } from '../middleware/validate.js';
import { updateProfileSchema } from '../utils/schemas.js';

export const profileRoutes = Router();
profileRoutes.get('/profile', c.getProfile);
profileRoutes.put('/profile', requireUser, validateBody(updateProfileSchema), c.updateProfile);
