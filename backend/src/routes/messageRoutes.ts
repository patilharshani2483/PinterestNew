import { Router } from 'express';
import * as c from '../controllers/messageController.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { requireAdmin } from '../middleware/session.js';
import { validateBody } from '../middleware/validate.js';
import { createMessageSchema } from '../utils/schemas.js';

export const messageRoutes = Router();
messageRoutes.post('/messages', rateLimit('message', 5, 60_000), validateBody(createMessageSchema), c.createMessage);
messageRoutes.get('/messages', requireAdmin, c.listMessages);
messageRoutes.put('/messages/:id/read', requireAdmin, c.markMessageRead);
messageRoutes.delete('/messages/:id', requireAdmin, c.deleteMessage);
