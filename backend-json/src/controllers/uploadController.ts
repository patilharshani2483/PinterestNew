import type { RequestHandler } from 'express';
import { uploadService } from '../container.js';
import { ApiError } from '../utils/apiError.js';
import { created } from '../utils/apiResponse.js';

export const uploadImageFile: RequestHandler = async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Attach an image in the "image" field');
  created(res, await uploadService.save(req.file.buffer));
};
