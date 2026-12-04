import { Router } from 'express';
import * as c from '../controllers/imageController.js';
import { requireUser } from '../middleware/session.js';
import { uploadMany, uploadOne, uploadVideo } from '../middleware/upload.js';
import { validateBody } from '../middleware/validate.js';
import { imageFormSchema, videoFormSchema } from '../utils/schemas.js';

export const imageRoutes = Router();
imageRoutes.post('/upload', requireUser, uploadOne, validateBody(imageFormSchema), c.uploadImage);
imageRoutes.post('/upload/video', requireUser, uploadVideo, validateBody(videoFormSchema), c.uploadVideoFile);
imageRoutes.post('/images', requireUser, uploadMany, validateBody(imageFormSchema), c.uploadImages);
imageRoutes.put('/images/:id', requireUser, uploadOne, validateBody(imageFormSchema), c.replaceImage);
imageRoutes.delete('/images/:id', requireUser, c.deleteImage);
