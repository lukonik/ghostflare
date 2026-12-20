CREATE TABLE posts (
  id TEXT PRIMARY KEY NOT NULL,
  uuid TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  author_id TEXT NOT NULL,
  lexical TEXT NOT NULL CHECK (json_valid(lexical)),
  html TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK (visibility IN ('public', 'members', 'paid')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT,
  published_by TEXT,
  CHECK (status = 'draft' OR (published_at IS NOT NULL AND published_by IS NOT NULL)),
  -- Keep 100 bytes for SQLite record headers under D1's decimal 2 MB limit.
  CONSTRAINT post_size CHECK (
    octet_length(id) + octet_length(uuid) + octet_length(title) + octet_length(slug) +
    octet_length(author_id) + octet_length(lexical) + octet_length(html) +
    octet_length(visibility) + octet_length(status) + octet_length(created_at) +
    octet_length(updated_at) + octet_length(coalesce(published_at, '')) +
    octet_length(coalesce(published_by, '')) <= 1999900
  )
);

CREATE INDEX posts_public ON posts (status, visibility, published_at DESC, updated_at DESC, id DESC);
CREATE INDEX posts_author ON posts (author_id, status, visibility, published_at DESC, updated_at DESC, id DESC);

CREATE TABLE post_emails (
  post_id TEXT PRIMARY KEY NOT NULL REFERENCES posts(id),
  newsletter_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status = 'pending')
);
