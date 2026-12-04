import { Router } from 'express';
import * as c from '../controllers/socialController.js';
import { requireUser } from '../middleware/session.js';
import { validateBody } from '../middleware/validate.js';
import { createCommentSchema, createReportSchema, savePinSchema, searchHistorySchema, sharePinSchema, updateCommentSchema } from '../utils/schemas.js';

export const socialRoutes = Router();

socialRoutes.get('/users/recommended', c.recommendedCreators);
socialRoutes.get('/users/:username', c.getUserProfile);
socialRoutes.get('/users/:username/followers', c.listFollowers);
socialRoutes.get('/users/:username/following', c.listFollowing);
socialRoutes.post('/users/:username/follow', requireUser, c.followUser);
socialRoutes.delete('/users/:username/follow', requireUser, c.unfollowUser);

socialRoutes.get('/follow-requests', requireUser, c.listFollowRequests);
socialRoutes.post('/follow-requests/:id/accept', requireUser, c.acceptFollowRequest);
socialRoutes.post('/follow-requests/:id/decline', requireUser, c.declineFollowRequest);

socialRoutes.get('/saved', requireUser, c.listSavedPins);
socialRoutes.post('/pins/:id/save', requireUser, validateBody(savePinSchema), c.savePin);
socialRoutes.delete('/pins/:id/save', requireUser, c.unsavePin);
socialRoutes.post('/pins/:id/share', validateBody(sharePinSchema), c.sharePin);

socialRoutes.post('/pins/:id/like', requireUser, c.likePin);
socialRoutes.delete('/pins/:id/like', requireUser, c.unlikePin);

socialRoutes.get('/projects/:id/comments', c.listComments);
socialRoutes.post('/projects/:id/comments', requireUser, validateBody(createCommentSchema), c.createComment);
socialRoutes.put('/comments/:id', requireUser, validateBody(updateCommentSchema), c.updateComment);
socialRoutes.delete('/comments/:id', requireUser, c.deleteComment);

socialRoutes.get('/notifications', requireUser, c.listNotifications);
socialRoutes.put('/notifications/read-all', requireUser, c.markAllNotificationsRead);
socialRoutes.put('/notifications/:id/read', requireUser, c.markNotificationRead);

socialRoutes.get('/search/history', requireUser, c.listSearchHistory);
socialRoutes.post('/search/history', requireUser, validateBody(searchHistorySchema), c.addSearchHistory);
socialRoutes.delete('/search/history', requireUser, c.clearSearchHistory);
socialRoutes.delete('/search/history/:id', requireUser, c.deleteSearchHistoryItem);

socialRoutes.post('/reports', requireUser, validateBody(createReportSchema), c.createReport);
