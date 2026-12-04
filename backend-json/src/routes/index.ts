import { Router } from 'express';
import { ok } from '../utils/apiResponse.js';
import { collectionRoutes } from './collectionRoutes.js';
import { messageRoutes } from './messageRoutes.js';
import { profileRoutes } from './profileRoutes.js';
import { projectRoutes } from './projectRoutes.js';
import { searchRoutes } from './searchRoutes.js';
import { uploadRoutes } from './uploadRoutes.js';

export const apiRoutes = Router();
apiRoutes.get('/health', (_req, res) => void ok(res, { status: 'ok' }));
apiRoutes.use(projectRoutes, searchRoutes, collectionRoutes, profileRoutes, uploadRoutes, messageRoutes);
