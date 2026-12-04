-- Upgrade schema for full multi-user Pinterest platform:
-- users, sessions, password resets, video pins, saved pins, boards privacy/covers,
-- followers, comments, likes, notifications, search history, and reports.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT,
  google_id TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  bio TEXT NOT NULL DEFAULT '',
  avatar_image_id TEXT REFERENCES project_images(id) ON DELETE SET NULL,
  cover_image_id TEXT REFERENCES project_images(id) ON DELETE SET NULL,
  website TEXT,
  socials TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(socials)),
  interests TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(interests)),
  followers_count INTEGER NOT NULL DEFAULT 0,
  following_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_users_avatar ON users(avatar_image_id);
CREATE INDEX idx_users_cover ON users(cover_image_id);

-- Ensure the default owner profile exists as a user record so existing projects/collections map cleanly.
INSERT OR IGNORE INTO users (id, email, username, name, role, bio, avatar_image_id, website, socials, interests, followers_count, following_count, created_at, updated_at)
SELECT
  'user-saurav',
  COALESCE(username, 'saurav') || '@pinterest.local',
  username,
  name,
  'admin',
  bio,
  avatar_image_id,
  website,
  socials,
  '["design","technology","ui-ux"]',
  followers,
  following,
  created_at,
  updated_at
FROM profiles
WHERE id = 'main';

INSERT OR IGNORE INTO users (id, email, username, name, role, bio, interests, followers_count, following_count, created_at, updated_at)
VALUES (
  'user-saurav',
  'saurav@pinterest.local',
  'saurav',
  'Saurav',
  'admin',
  'Full-stack developer and interface designer.',
  '["design","technology","ui-ux"]',
  1284,
  96,
  '2026-11-20T09:00:00.000Z',
  '2026-11-20T09:00:00.000Z'
);

CREATE TABLE user_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  remember_me INTEGER NOT NULL DEFAULT 1 CHECK (remember_me IN (0, 1)),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX idx_user_sessions_expiry ON user_sessions(expires_at);

CREATE TABLE password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_password_resets_user ON password_resets(user_id);

ALTER TABLE projects ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE projects ADD COLUMN media_type TEXT NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video'));
ALTER TABLE projects ADD COLUMN video_storage TEXT CHECK (video_storage IN ('r2', 'static'));
ALTER TABLE projects ADD COLUMN video_key TEXT;
ALTER TABLE projects ADD COLUMN video_content_type TEXT;
ALTER TABLE projects ADD COLUMN video_size_bytes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN video_duration INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1));
ALTER TABLE projects ADD COLUMN likes_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN saves_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN comments_count INTEGER NOT NULL DEFAULT 0;

UPDATE projects SET user_id = 'user-saurav' WHERE user_id IS NULL;

CREATE INDEX idx_projects_user ON projects(user_id, created_at DESC);
CREATE INDEX idx_projects_media ON projects(media_type, created_at DESC);

CREATE TABLE pin_videos (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  storage TEXT NOT NULL CHECK (storage IN ('r2', 'static')),
  object_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  duration INTEGER NOT NULL DEFAULT 0,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (storage, object_key)
);
CREATE INDEX idx_videos_project ON pin_videos(project_id);

-- Recreate collections to scope uniqueness per user and support privacy + custom cover images.
CREATE TABLE _backup_collection_projects (
  collection_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO _backup_collection_projects SELECT collection_id, project_id, position, created_at, updated_at FROM collection_projects;

CREATE TABLE collections_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-saurav' REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL COLLATE NOCASE,
  description TEXT NOT NULL DEFAULT '',
  is_private INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1)),
  cover_image_id TEXT REFERENCES project_images(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, name)
);
INSERT INTO collections_new (id, user_id, name, description, is_private, cover_image_id, created_at, updated_at)
SELECT id, 'user-saurav', name, description, 0, NULL, created_at, updated_at FROM collections;

DROP TABLE collection_projects;
DROP TABLE collections;
ALTER TABLE collections_new RENAME TO collections;
CREATE INDEX idx_collections_recent ON collections(created_at DESC);
CREATE INDEX idx_collections_user ON collections(user_id, created_at DESC);

CREATE TABLE collection_projects (
  collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (collection_id, project_id)
) WITHOUT ROWID;
CREATE INDEX idx_collection_projects_project ON collection_projects(project_id);
INSERT OR IGNORE INTO collection_projects SELECT collection_id, project_id, position, created_at, updated_at FROM _backup_collection_projects;
DROP TABLE _backup_collection_projects;

CREATE TABLE saved_pins (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  board_id TEXT REFERENCES collections(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, project_id)
) WITHOUT ROWID;
CREATE INDEX idx_saved_pins_project ON saved_pins(project_id);

CREATE TABLE followers (
  follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
) WITHOUT ROWID;
CREATE INDEX idx_followers_following ON followers(following_id);

CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_comments_project ON comments(project_id, created_at ASC);
CREATE INDEX idx_comments_user ON comments(user_id);

CREATE TABLE pin_likes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  reaction TEXT NOT NULL DEFAULT 'like',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, project_id)
) WITHOUT ROWID;
CREATE INDEX idx_pin_likes_project ON pin_likes(project_id);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('follow', 'comment', 'reply', 'like', 'save', 'system')),
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  comment_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

CREATE TABLE search_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  query TEXT NOT NULL COLLATE NOCASE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, query)
);
CREATE INDEX idx_search_history_user ON search_history(user_id, updated_at DESC);

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  comment_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_reports_project ON reports(project_id);
