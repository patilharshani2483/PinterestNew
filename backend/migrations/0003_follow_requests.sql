-- Add follow approval privacy setting and follow requests workflow.

ALTER TABLE users ADD COLUMN require_follow_approval INTEGER NOT NULL DEFAULT 0 CHECK (require_follow_approval IN (0, 1));

CREATE TABLE follow_requests (
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (requester_id, target_id),
  CHECK (requester_id <> target_id)
);
CREATE INDEX idx_follow_requests_target ON follow_requests(target_id, status, created_at DESC);
CREATE INDEX idx_follow_requests_requester ON follow_requests(requester_id, status);

-- Recreate notifications table to include 'follow_request' and 'follow_accepted' notification types.
CREATE TABLE _backup_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  actor_id TEXT,
  type TEXT NOT NULL,
  project_id TEXT,
  comment_id TEXT,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO _backup_notifications SELECT id, user_id, actor_id, type, project_id, comment_id, message, is_read, created_at, updated_at FROM notifications;

DROP TABLE notifications;

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('follow', 'follow_request', 'follow_accepted', 'comment', 'reply', 'like', 'save', 'system')),
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  comment_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

INSERT INTO notifications SELECT id, user_id, actor_id, type, project_id, comment_id, message, is_read, created_at, updated_at FROM _backup_notifications;
DROP TABLE _backup_notifications;
