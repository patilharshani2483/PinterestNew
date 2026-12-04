import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { collectionService, projectRepository, socialRepository, userRepository } from '../container.js';
import { currentAdmin, currentUser } from '../middleware/session.js';
import { ApiError } from '../utils/apiError.js';
import { created, ok } from '../utils/apiResponse.js';
import { shortId } from '../utils/id.js';

// --- Public User Profiles & Follow ---
export const getUserProfile: RequestHandler<{ username: string }> = async (req, res) => {
  const user = await userRepository.findByUsername(req.params.username);
  if (!user) throw ApiError.notFound('User');
  const viewerId = currentUser(res)?.id ?? null;
  const [isFollowing, hasPending, boards, pins] = await Promise.all([
    viewerId && viewerId !== user.id ? userRepository.isFollowing(viewerId, user.id) : Promise.resolve(false),
    viewerId && viewerId !== user.id ? userRepository.hasPendingRequest(viewerId, user.id) : Promise.resolve(false),
    collectionService.list(viewerId, user.id),
    projectRepository.query({ userId: user.id, viewerId, sort: 'recent', page: 1, limit: 1 }),
  ]);
  const followStatus: 'none' | 'requested' | 'following' = isFollowing ? 'following' : hasPending ? 'requested' : 'none';
  ok(res, {
    ...user,
    isFollowing,
    followStatus,
    pinsCount: pins.meta.total,
    boardsCount: boards.length,
  });
};

export const recommendedCreators: RequestHandler = async (_req, res) => {
  const viewerId = currentUser(res)?.id;
  ok(res, await userRepository.recommended(viewerId, 8));
};

export const followUser: RequestHandler<{ username: string }> = async (req, res) => {
  const actor = currentUser(res)!;
  const target = await userRepository.findByUsername(req.params.username);
  if (!target) throw ApiError.notFound('User');
  if (target.id === actor.id) throw ApiError.badRequest('You cannot follow yourself');

  if (await userRepository.isFollowing(actor.id, target.id)) {
    ok(res, { following: true, requested: false, followStatus: 'following', followers: target.followers });
    return;
  }

  if (target.requireFollowApproval) {
    const reqCreated = await userRepository.createFollowRequest(randomUUID(), actor.id, target.id);
    if (reqCreated.newlyCreated) {
      await socialRepository.createNotification({
        id: randomUUID(),
        userId: target.id,
        actorId: actor.id,
        type: 'follow_request',
        message: `${actor.name} requested to follow you`,
      });
    }
    ok(res, { following: false, requested: true, followStatus: 'requested', followers: target.followers });
    return;
  }

  const added = await userRepository.follow(actor.id, target.id);
  if (added) {
    await socialRepository.createNotification({
      id: randomUUID(),
      userId: target.id,
      actorId: actor.id,
      type: 'follow',
      message: `${actor.name} started following you`,
    });
  }
  const updated = await userRepository.findByUsername(req.params.username);
  ok(res, { following: true, requested: false, followStatus: 'following', followers: updated?.followers ?? target.followers });
};

export const unfollowUser: RequestHandler<{ username: string }> = async (req, res) => {
  const actor = currentUser(res)!;
  const target = await userRepository.findByUsername(req.params.username);
  if (!target) throw ApiError.notFound('User');
  await userRepository.unfollow(actor.id, target.id);
  const updated = await userRepository.findByUsername(req.params.username);
  ok(res, { following: false, requested: false, followStatus: 'none', followers: updated?.followers ?? target.followers });
};

export const listFollowRequests: RequestHandler = async (_req, res) => {
  const actor = currentUser(res)!;
  ok(res, await userRepository.listFollowRequests(actor.id));
};

export const acceptFollowRequest: RequestHandler<{ id: string }> = async (req, res) => {
  const actor = currentUser(res)!;
  const reqItem = await userRepository.findFollowRequestById(req.params.id);
  if (!reqItem || reqItem.status !== 'pending') throw ApiError.notFound('Follow request');
  if (reqItem.targetId !== actor.id) throw ApiError.forbidden();

  await userRepository.acceptFollowRequest(reqItem);
  await socialRepository.createNotification({
    id: randomUUID(),
    userId: reqItem.requesterId,
    actorId: actor.id,
    type: 'follow_accepted',
    message: `${actor.name} accepted your follow request`,
  });
  const updated = await userRepository.findById(actor.id);
  ok(res, { accepted: true, followers: updated?.followers ?? actor.followers });
};

export const declineFollowRequest: RequestHandler<{ id: string }> = async (req, res) => {
  const actor = currentUser(res)!;
  const reqItem = await userRepository.findFollowRequestById(req.params.id);
  if (!reqItem || reqItem.status !== 'pending') throw ApiError.notFound('Follow request');
  if (reqItem.targetId !== actor.id) throw ApiError.forbidden();

  await userRepository.declineFollowRequest(reqItem.id);
  ok(res, { declined: true });
};

export const listFollowers: RequestHandler<{ username: string }> = async (req, res) => {
  const target = await userRepository.findByUsername(req.params.username);
  if (!target) throw ApiError.notFound('User');
  ok(res, await userRepository.listFollowers(target.id, currentUser(res)?.id));
};

export const listFollowing: RequestHandler<{ username: string }> = async (req, res) => {
  const target = await userRepository.findByUsername(req.params.username);
  if (!target) throw ApiError.notFound('User');
  ok(res, await userRepository.listFollowing(target.id, currentUser(res)?.id));
};

// --- Saved Pins ---
export const listSavedPins: RequestHandler = async (_req, res) => {
  const user = currentUser(res)!;
  ok(res, await socialRepository.listSavedPinIds(user.id));
};

export const savePin: RequestHandler<{ id: string }> = async (req, res) => {
  const user = currentUser(res)!;
  const pin = await projectRepository.findById(req.params.id, user.id);
  if (!pin || (pin.isPrivate && pin.userId !== user.id)) throw ApiError.notFound('Pin');
  const boardId = (req.body as { boardId?: string | null })?.boardId ?? null;
  if (boardId) {
    const board = await collectionService.getForViewer(boardId, user.id);
    if (board.userId !== user.id) throw ApiError.forbidden('You can only save to your own boards');
  }
  const result = await socialRepository.savePin(user.id, pin.id, boardId);
  if (result.newlySaved && pin.userId && pin.userId !== user.id) {
    await socialRepository.createNotification({
      id: randomUUID(),
      userId: pin.userId,
      actorId: user.id,
      type: 'save',
      projectId: pin.id,
      message: `${user.name} saved your Pin "${pin.title}"`,
    });
  }
  ok(res, { saved: true });
};

export const unsavePin: RequestHandler<{ id: string }> = async (req, res) => {
  const user = currentUser(res)!;
  ok(res, await socialRepository.unsavePin(user.id, req.params.id));
};

export const sharePin: RequestHandler<{ id: string }> = async (req, res) => {
  const viewerId = currentUser(res)?.id ?? null;
  const pin = (await projectRepository.findById(req.params.id, viewerId)) ?? (await projectRepository.findBySlug(req.params.id, viewerId));
  if (!pin || (pin.isPrivate && pin.userId !== viewerId)) throw ApiError.notFound('Pin');
  ok(res, await socialRepository.recordShare(pin.id));
};

// --- Likes ---
export const likePin: RequestHandler<{ id: string }> = async (req, res) => {
  const user = currentUser(res)!;
  const pin = await projectRepository.findById(req.params.id, user.id);
  if (!pin || (pin.isPrivate && pin.userId !== user.id)) throw ApiError.notFound('Pin');
  const resLike = await socialRepository.likePin(user.id, pin.id);
  if (resLike.added && pin.userId && pin.userId !== user.id) {
    await socialRepository.createNotification({
      id: randomUUID(),
      userId: pin.userId,
      actorId: user.id,
      type: 'like',
      projectId: pin.id,
      message: `${user.name} liked your Pin "${pin.title}"`,
    });
  }
  ok(res, { liked: resLike.liked, likesCount: resLike.likesCount });
};

export const unlikePin: RequestHandler<{ id: string }> = async (req, res) => {
  const user = currentUser(res)!;
  const pin = await projectRepository.findById(req.params.id, user.id);
  if (!pin) throw ApiError.notFound('Pin');
  ok(res, await socialRepository.unlikePin(user.id, pin.id));
};

// --- Comments ---
export const listComments: RequestHandler<{ id: string }> = async (req, res) => {
  const pin = await projectRepository.findById(req.params.id, currentUser(res)?.id);
  if (!pin || (pin.isPrivate && pin.userId !== currentUser(res)?.id)) throw ApiError.notFound('Pin');
  ok(res, await socialRepository.listComments(pin.id));
};

export const createComment: RequestHandler<{ id: string }> = async (req, res) => {
  const user = currentUser(res)!;
  const pin = await projectRepository.findById(req.params.id, user.id);
  if (!pin || (pin.isPrivate && pin.userId !== user.id)) throw ApiError.notFound('Pin');
  const { body, parentId } = req.body as { body: string; parentId?: string | null };
  let parentComment = null;
  if (parentId) {
    parentComment = await socialRepository.findCommentById(parentId);
    if (!parentComment || parentComment.projectId !== pin.id) {
      throw ApiError.badRequest('Parent comment not found on this Pin');
    }
  }
  const comment = await socialRepository.createComment(randomUUID(), pin.id, user.id, body, parentId ?? null);
  if (parentComment && parentComment.userId !== user.id) {
    await socialRepository.createNotification({
      id: randomUUID(),
      userId: parentComment.userId,
      actorId: user.id,
      type: 'reply',
      projectId: pin.id,
      commentId: comment.id,
      message: `${user.name} replied to your comment on "${pin.title}"`,
    });
  } else if (pin.userId && pin.userId !== user.id) {
    await socialRepository.createNotification({
      id: randomUUID(),
      userId: pin.userId,
      actorId: user.id,
      type: 'comment',
      projectId: pin.id,
      commentId: comment.id,
      message: `${user.name} commented on "${pin.title}"`,
    });
  }
  created(res, comment);
};

export const updateComment: RequestHandler<{ id: string }> = async (req, res) => {
  const user = currentUser(res)!;
  const comment = await socialRepository.findCommentById(req.params.id);
  if (!comment) throw ApiError.notFound('Comment');
  if (comment.userId !== user.id && !currentAdmin(res) && user.role !== 'admin') throw ApiError.forbidden();
  ok(res, await socialRepository.updateComment(comment.id, (req.body as { body: string }).body));
};

export const deleteComment: RequestHandler<{ id: string }> = async (req, res) => {
  const user = currentUser(res)!;
  const comment = await socialRepository.findCommentById(req.params.id);
  if (!comment) throw ApiError.notFound('Comment');
  if (comment.userId !== user.id && !currentAdmin(res) && user.role !== 'admin') throw ApiError.forbidden();
  await socialRepository.deleteComment(comment.id, comment.projectId);
  ok(res, { id: comment.id });
};

// --- Notifications ---
export const listNotifications: RequestHandler = async (_req, res) => {
  const user = currentUser(res)!;
  const items = await socialRepository.listNotifications(user.id);
  ok(res, items, { unread: items.filter((i) => !i.read).length });
};

export const markNotificationRead: RequestHandler<{ id: string }> = async (req, res) => {
  const user = currentUser(res)!;
  if (!(await socialRepository.markNotificationRead(req.params.id, user.id))) throw ApiError.notFound('Notification');
  ok(res, { id: req.params.id, read: true });
};

export const markAllNotificationsRead: RequestHandler = async (_req, res) => {
  const user = currentUser(res)!;
  await socialRepository.markAllNotificationsRead(user.id);
  ok(res, { ok: true });
};

// --- Search History ---
export const listSearchHistory: RequestHandler = async (_req, res) => {
  const user = currentUser(res)!;
  ok(res, await socialRepository.listSearchHistory(user.id));
};

export const addSearchHistory: RequestHandler = async (req, res) => {
  const user = currentUser(res)!;
  await socialRepository.recordSearch(shortId(), user.id, (req.body as { query: string }).query);
  ok(res, await socialRepository.listSearchHistory(user.id));
};

export const deleteSearchHistoryItem: RequestHandler<{ id: string }> = async (req, res) => {
  const user = currentUser(res)!;
  await socialRepository.removeSearchHistoryItem(user.id, decodeURIComponent(req.params.id));
  ok(res, { ok: true });
};

export const clearSearchHistory: RequestHandler = async (_req, res) => {
  const user = currentUser(res)!;
  await socialRepository.clearSearchHistory(user.id);
  ok(res, { ok: true });
};

// --- Reports ---
export const createReport: RequestHandler = async (req, res) => {
  const user = currentUser(res)!;
  const body = req.body as { projectId?: string | null; commentId?: string | null; reason: string; details: string };
  const report = await socialRepository.createReport({
    id: randomUUID(),
    reporterId: user.id,
    projectId: body.projectId,
    commentId: body.commentId,
    reason: body.reason,
    details: body.details,
  });
  created(res, report);
};
