-- The publication's original browser key stays in content_key. Custom
-- integrations have a separate public key and a private signing key.
CREATE TABLE integrations (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 24),
  type TEXT NOT NULL CHECK (type = 'custom'),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 191),
  slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 1 AND 191),
  icon_image TEXT CHECK (length(icon_image) <= 2000),
  description TEXT CHECK (length(description) <= 2000),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE api_keys (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 24),
  type TEXT NOT NULL CHECK (type IN ('content', 'admin')),
  secret TEXT NOT NULL UNIQUE CHECK (secret NOT GLOB '*[^0-9a-f]*'),
  role_id TEXT REFERENCES staff_role(id),
  integration_id TEXT REFERENCES integrations(id) ON DELETE CASCADE,
  user_id TEXT UNIQUE REFERENCES staff_user(id) ON DELETE CASCADE,
  last_seen_at TEXT,
  last_seen_version TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (integration_id, type),
  CHECK ((integration_id IS NULL) <> (user_id IS NULL)),
  CHECK (
    (type = 'admin' AND role_id IS NOT NULL AND length(secret) = 64) OR
    (type = 'content' AND role_id IS NULL AND user_id IS NULL AND length(secret) = 26)
  )
);
