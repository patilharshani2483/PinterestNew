import { Router } from 'express';
import { uploadImageFile } from '../controllers/uploadController.js';
import { requireOwner } from '../middleware/requireOwner.js';
import { uploadImage } from '../middleware/upload.js';

export const uploadRoutes = Router();
uploadRoutes.post('/upload', requireOwner, uploadImage, uploadImageFile);
