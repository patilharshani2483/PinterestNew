import { Router } from 'express';
import * as c from '../controllers/messageController.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { requireOwner } from '../middleware/requireOwner.js';
import { validateBody } from '../middleware/validate.js';
import { createMessageSchema } from '../utils/schemas.js';

export const messageRoutes = Router();
messageRoutes.post('/messages', rateLimit(5, 60_000), validateBody(createMessageSchema), c.createMessage);
messageRoutes.get('/messages', requireOwner, c.listMessages);
messageRoutes.put('/messages/:id/read', requireOwner, c.markMessageRead);
messageRoutes.delete('/messages/:id', requireOwner, c.deleteMessage);
