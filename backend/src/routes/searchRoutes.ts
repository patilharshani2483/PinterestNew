import { Router } from 'express';
import { search, suggestions } from '../controllers/searchController.js';
import { validateQuery } from '../middleware/validate.js';
import { searchQuery, suggestionsQuery } from '../utils/schemas.js';

export const searchRoutes = Router();
searchRoutes.get('/search', validateQuery(searchQuery), search);
searchRoutes.get('/search/suggestions', validateQuery(suggestionsQuery), suggestions);
