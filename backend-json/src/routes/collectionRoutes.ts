import { Router } from 'express';
import * as c from '../controllers/collectionController.js';
import { requireOwner } from '../middleware/requireOwner.js';
import { validateBody } from '../middleware/validate.js';
import { createCollectionSchema, updateCollectionSchema } from '../utils/schemas.js';

export const collectionRoutes = Router();
collectionRoutes.get('/collections', c.listCollections);
collectionRoutes.post('/collections', requireOwner, validateBody(createCollectionSchema), c.createCollection);
collectionRoutes.put('/collections/:id', requireOwner, validateBody(updateCollectionSchema), c.updateCollection);
collectionRoutes.delete('/collections/:id', requireOwner, c.deleteCollection);
