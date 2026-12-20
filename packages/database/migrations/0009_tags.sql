CREATE TABLE tags (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 191),
    slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 1 AND 191),
    description TEXT,
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'internal')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX tags_name ON tags (name);

CREATE TABLE posts_tags (
    post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL CHECK (sort_order >= 0),
    PRIMARY KEY (post_id, tag_id),
    UNIQUE (post_id, sort_order)
);
CREATE INDEX posts_tags_archive ON posts_tags (tag_id, post_id);

-- Post writes already rotate the revision for published assignments. Even
-- unused tags affect the Content API pagination total.
CREATE TRIGGER tag_added AFTER INSERT ON tags
BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;
CREATE TRIGGER tag_changed AFTER UPDATE ON tags
BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;
CREATE TRIGGER tag_deleted AFTER DELETE ON tags
BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;
