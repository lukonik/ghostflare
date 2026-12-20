-- Keep the existing unique slug, publication triggers and pending email references.
-- Both type names use four bytes from the 100-byte record allowance in 0001.
ALTER TABLE posts ADD COLUMN type TEXT NOT NULL DEFAULT 'post'
    CHECK (type IN ('post', 'page'));
ALTER TABLE posts ADD COLUMN show_title_and_feature_image INTEGER NOT NULL DEFAULT 1
    CHECK (show_title_and_feature_image IN (0, 1));

DROP INDEX posts_public;
CREATE INDEX posts_public ON posts (type, status, visibility, published_at DESC, updated_at DESC, id DESC);
DROP INDEX posts_author;
CREATE INDEX posts_author ON posts (type, author_id, status, visibility, published_at DESC, updated_at DESC, id DESC);
