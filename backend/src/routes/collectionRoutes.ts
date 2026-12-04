import { Router } from 'express';
import * as c from '../controllers/collectionController.js';
import { requireUser } from '../middleware/session.js';
import { validateBody } from '../middleware/validate.js';
import { createCollectionSchema, updateCollectionSchema } from '../utils/schemas.js';

export const collectionRoutes = Router();
collectionRoutes.get('/collections', c.listCollections);
collectionRoutes.get('/collections/:id', c.getCollection);
collectionRoutes.post('/collections', requireUser, validateBody(createCollectionSchema), c.createCollection);
collectionRoutes.put('/collections/:id', requireUser, validateBody(updateCollectionSchema), c.updateCollection);
collectionRoutes.delete('/collections/:id', requireUser, c.deleteCollection);
