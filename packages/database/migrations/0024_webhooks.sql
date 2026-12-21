CREATE TABLE webhooks (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 24),
  event TEXT NOT NULL CHECK (length(event) BETWEEN 1 AND 50 AND event = lower(event)),
  target_url TEXT NOT NULL CHECK (length(target_url) BETWEEN 1 AND 2000),
  name TEXT CHECK (length(name) <= 191),
  secret TEXT CHECK (length(secret) <= 191),
  api_version TEXT NOT NULL CHECK (length(api_version) BETWEEN 1 AND 50),
  integration_id TEXT NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
  last_triggered_at TEXT,
  last_triggered_status TEXT CHECK (length(last_triggered_status) <= 50),
  last_triggered_error TEXT CHECK (length(last_triggered_error) <= 50),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  -- Ghost compares targets with JavaScript toLowerCase, including non-ASCII paths.
  target_key TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  UNIQUE (event, target_key)
);

CREATE INDEX webhooks_integration ON webhooks (integration_id);

-- Ghost includes these private Lexical snapshots in post webhook payloads.
-- Store each separately so a near-limit document is never aggregated into
-- one D1 value with its history. Canonical UTC versions order the snapshots.
CREATE TABLE post_revisions (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(12)))),
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  author_id TEXT REFERENCES staff_user(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  lexical TEXT NOT NULL,
  feature_image TEXT,
  feature_image_alt TEXT,
  custom_excerpt TEXT,
  post_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  UNIQUE (post_id, created_at)
);

CREATE TRIGGER post_revision_initial AFTER INSERT ON posts WHEN NEW.type = 'post' BEGIN
  INSERT INTO post_revisions (post_id, created_at, author_id, title, lexical,
    feature_image, feature_image_alt, custom_excerpt, post_status, reason)
  VALUES (NEW.id, NEW.updated_at, NEW.author_id, NEW.title, NEW.lexical,
    NEW.feature_image, NEW.feature_image_alt, NEW.custom_excerpt, NEW.status, 'initial_revision');
END;

CREATE TRIGGER post_revision_saved AFTER UPDATE OF updated_at ON posts
WHEN NEW.type = 'post' AND NEW.updated_at <> OLD.updated_at BEGIN
  INSERT INTO post_revisions (post_id, created_at, author_id, title, lexical,
    feature_image, feature_image_alt, custom_excerpt, post_status, reason)
  SELECT NEW.id, NEW.updated_at,
    CASE WHEN OLD.status = 'scheduled' AND NEW.status = 'published'
      THEN NEW.published_by ELSE NEW.author_id END,
    NEW.title, NEW.lexical, NEW.feature_image, NEW.feature_image_alt, NEW.custom_excerpt, NEW.status,
    CASE WHEN last.id IS NULL THEN 'initial_revision'
      WHEN NEW.status = 'published' THEN 'published'
      WHEN OLD.status = 'published' AND NEW.status = 'draft' THEN 'unpublished'
      ELSE 'background_save' END
  FROM (SELECT 1) LEFT JOIN post_revisions last ON last.rowid = (
    SELECT rowid FROM post_revisions WHERE post_id = NEW.id ORDER BY created_at DESC LIMIT 1
  )
  WHERE last.id IS NULL OR NEW.status = 'published'
    OR (OLD.status = 'published' AND NEW.status = 'draft')
    OR (NEW.updated_at > strftime('%Y-%m-%dT%H:%M:%fZ', last.created_at, '+10 minutes')
      AND (last.title IS NOT NEW.title OR last.feature_image IS NOT NEW.feature_image
        OR last.custom_excerpt IS NOT NEW.custom_excerpt OR last.lexical IS NOT NEW.lexical));
END;

CREATE TRIGGER post_revision_limit AFTER INSERT ON post_revisions BEGIN
  DELETE FROM post_revisions WHERE rowid IN (
    SELECT rowid FROM post_revisions WHERE post_id = NEW.post_id
      ORDER BY created_at DESC LIMIT -1 OFFSET 25
  );
END;
