-- A post's original author remains first. The indexed author_id on posts
-- still identifies that writer for permissions and single-author clients.
CREATE TABLE posts_authors (
    post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES staff_user(id),
    sort_order INTEGER NOT NULL CHECK (sort_order >= 0),
    PRIMARY KEY (post_id, author_id),
    UNIQUE (post_id, sort_order)
);
CREATE INDEX posts_authors_archive ON posts_authors (author_id, post_id);

INSERT INTO posts_authors (post_id, author_id, sort_order)
SELECT id, author_id, 0 FROM posts;

-- Better Auth already stores the profile image in staff_user.image.
ALTER TABLE staff_user ADD COLUMN cover_image TEXT;
ALTER TABLE staff_user ADD COLUMN bio TEXT;
ALTER TABLE staff_user ADD COLUMN website TEXT;
ALTER TABLE staff_user ADD COLUMN location TEXT;
ALTER TABLE staff_user ADD COLUMN facebook TEXT;
ALTER TABLE staff_user ADD COLUMN twitter TEXT;
ALTER TABLE staff_user ADD COLUMN threads TEXT;
ALTER TABLE staff_user ADD COLUMN bluesky TEXT;
ALTER TABLE staff_user ADD COLUMN mastodon TEXT;
ALTER TABLE staff_user ADD COLUMN tiktok TEXT;
ALTER TABLE staff_user ADD COLUMN youtube TEXT;
ALTER TABLE staff_user ADD COLUMN instagram TEXT;
ALTER TABLE staff_user ADD COLUMN linkedin TEXT;
ALTER TABLE staff_user ADD COLUMN meta_title TEXT;
ALTER TABLE staff_user ADD COLUMN meta_description TEXT;

-- Assignment changes accompany versioned post writes, which already
-- rotate the public revision. Sign-ins and role changes leave it alone.
DROP TRIGGER author_renamed;
CREATE TRIGGER author_profile_changed AFTER UPDATE OF
    name, slug, image, cover_image, bio, website, location, facebook, twitter,
    threads, bluesky, mastodon, tiktok, youtube, instagram, linkedin,
    meta_title, meta_description ON staff_user
BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;

-- Old cache entries contain single-author responses without profile fields.
UPDATE public_revision SET value = hex(randomblob(16));
