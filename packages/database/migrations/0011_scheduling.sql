-- Rebuild the status CHECK from 0001. Keep the column order from 0008
-- and its allowance for the type and display flag in the record header.
CREATE TABLE posts_next (
    id TEXT PRIMARY KEY NOT NULL,
    uuid TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    author_id TEXT NOT NULL,
    lexical TEXT NOT NULL CHECK (json_valid(lexical)),
    html TEXT NOT NULL,
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'members', 'paid')),
    status TEXT NOT NULL CHECK (status IN ('draft', 'scheduled', 'published')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    published_at TEXT,
    published_by TEXT,
    type TEXT NOT NULL DEFAULT 'post' CHECK (type IN ('post', 'page')),
    show_title_and_feature_image INTEGER NOT NULL DEFAULT 1 CHECK (show_title_and_feature_image IN (0, 1)),
    CHECK (status = 'draft' OR published_at IS NOT NULL),
    CONSTRAINT published_requires_publisher CHECK (status != 'published' OR published_by IS NOT NULL),
    -- The due index compares timestamps as text. Require normalized UTC.
    CHECK (status != 'scheduled' OR published_at IS strftime('%Y-%m-%dT%H:%M:%fZ', published_at)),
    CONSTRAINT post_size CHECK (
        octet_length(id) + octet_length(uuid) + octet_length(title) + octet_length(slug) +
        octet_length(author_id) + octet_length(lexical) + octet_length(html) +
        octet_length(visibility) + octet_length(status) + octet_length(created_at) +
        octet_length(updated_at) + octet_length(coalesce(published_at, '')) +
        -- Leave space for the 24-byte Owner ID when the schedule fires.
        max(octet_length(coalesce(published_by, '')), CASE WHEN status = 'scheduled' THEN 24 ELSE 0 END) <= 1999900
    )
);
INSERT INTO posts_next SELECT * FROM posts;

-- DROP TABLE cascades to authors and tags and is blocked by pending mail.
-- Move all three sets of references aside inside the migration batch.
CREATE TABLE saved_authors AS SELECT * FROM posts_authors;
CREATE TABLE saved_tags AS SELECT * FROM posts_tags;
CREATE TABLE saved_emails AS SELECT * FROM post_emails;
DELETE FROM posts_authors;
DELETE FROM posts_tags;
DELETE FROM post_emails;
DROP TABLE posts;
ALTER TABLE posts_next RENAME TO posts;
INSERT INTO posts_authors SELECT * FROM saved_authors;
INSERT INTO posts_tags SELECT * FROM saved_tags;
INSERT INTO post_emails SELECT * FROM saved_emails;
DROP TABLE saved_authors;
DROP TABLE saved_tags;
DROP TABLE saved_emails;

CREATE INDEX posts_public ON posts (type, status, visibility, published_at DESC, updated_at DESC, id DESC);
CREATE INDEX posts_author ON posts (type, author_id, status, visibility, published_at DESC, updated_at DESC, id DESC);
CREATE INDEX posts_due ON posts (published_at) WHERE status = 'scheduled';

CREATE TRIGGER post_published AFTER INSERT ON posts WHEN new.status = 'published'
BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;

CREATE TRIGGER post_changed AFTER UPDATE ON posts
WHEN old.status = 'published' OR new.status = 'published'
BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;

CREATE TRIGGER post_deleted AFTER DELETE ON posts WHEN old.status = 'published'
BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;
