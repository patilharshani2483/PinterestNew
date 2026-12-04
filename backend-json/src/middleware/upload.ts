import multer from 'multer';
import { env } from '../config/env.js';
import { ALLOWED_MIME } from '../services/uploadService.js';
import { ApiError } from '../utils/apiError.js';

/** Held in memory so nothing reaches disk until the service has verified the bytes. */
export const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadBytes, files: 1, fields: 5 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype)) cb(null, true);
    else cb(ApiError.badRequest('Only JPEG, PNG, WebP and GIF images are supported'));
  },
}).single('image');
