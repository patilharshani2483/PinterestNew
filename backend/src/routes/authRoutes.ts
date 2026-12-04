import { Router } from 'express';
import * as c from '../controllers/authController.js';
import { validateBody } from '../middleware/validate.js';
import { forgotPasswordSchema, googleAuthSchema, loginSchema, registerSchema, resetPasswordSchema } from '../utils/schemas.js';

export const authRoutes = Router();
authRoutes.post('/auth/register', validateBody(registerSchema), c.register);
authRoutes.post('/auth/login', validateBody(loginSchema), c.login);
authRoutes.post('/auth/google', validateBody(googleAuthSchema), c.googleLogin);
authRoutes.post('/auth/forgot-password', validateBody(forgotPasswordSchema), c.forgotPassword);
authRoutes.post('/auth/reset-password', validateBody(resetPasswordSchema), c.resetPassword);
authRoutes.post('/auth/logout', c.logout);
authRoutes.get('/auth/me', c.me);
authRoutes.get('/auth/providers', c.providers);
