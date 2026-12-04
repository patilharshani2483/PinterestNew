import { Router } from 'express';
import { attachSession } from '../middleware/session.js';
import { ok } from '../utils/apiResponse.js';
import { authRoutes } from './authRoutes.js';
import { collectionRoutes } from './collectionRoutes.js';
import { imageRoutes } from './imageRoutes.js';
import { messageRoutes } from './messageRoutes.js';
import { profileRoutes } from './profileRoutes.js';
import { projectRoutes } from './projectRoutes.js';
import { searchRoutes } from './searchRoutes.js';
import { socialRoutes } from './socialRoutes.js';

export const apiRoutes = Router();
apiRoutes.get('/health', (_req, res) => void ok(res, { status: 'ok' }));
apiRoutes.use(attachSession);
apiRoutes.use(projectRoutes, searchRoutes, collectionRoutes, profileRoutes, authRoutes, imageRoutes, messageRoutes, socialRoutes);
