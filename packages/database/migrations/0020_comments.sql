ALTER TABLE publication ADD COLUMN comments_enabled TEXT NOT NULL DEFAULT 'all'
    CHECK (comments_enabled IN ('off', 'all', 'paid'));

-- Retain expired restrictions for staff inspection until explicitly enabled.
ALTER TABLE member_profile ADD COLUMN commenting_reason TEXT
    CHECK (length(commenting_reason) BETWEEN 1 AND 2000);
ALTER TABLE member_profile ADD COLUMN commenting_until TEXT
    CHECK (commenting_until IS NULL OR (commenting_reason IS NOT NULL AND
        commenting_until IS strftime('%Y-%m-%dT%H:%M:%fZ', commenting_until)));

CREATE TABLE comments (
    id TEXT PRIMARY KEY NOT NULL,
    post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    member_id TEXT REFERENCES member_profile(id) ON DELETE SET NULL,
    parent_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
    in_reply_to_id TEXT REFERENCES comments(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden', 'deleted')),
    html TEXT NOT NULL CHECK (length(trim(html)) > 0),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    edited_at TEXT,
    pinned_at TEXT,
    CHECK (pinned_at IS NULL OR (parent_id IS NULL AND status <> 'deleted')),
    CHECK (in_reply_to_id IS NULL OR parent_id IS NOT NULL),
    -- Reserve space for both timestamps, even on an initially unpinned row.
    CONSTRAINT comment_size CHECK (octet_length(html) + octet_length(id) +
        octet_length(post_id) + octet_length(coalesce(member_id, '')) +
        octet_length(coalesce(parent_id, '')) + octet_length(coalesce(in_reply_to_id, '')) +
        octet_length(created_at) + 60 <= 1999900)
);
CREATE INDEX comments_post ON comments(post_id, parent_id, created_at, id);
CREATE INDEX comments_parent ON comments(parent_id, in_reply_to_id, status);
CREATE INDEX comments_target ON comments(in_reply_to_id, status);
CREATE INDEX comments_member ON comments(member_id);
CREATE INDEX comments_recent ON comments(created_at, id);

-- Every reply belongs to a root on the same post. Direct targets are siblings
-- in that thread. A missing or deleted target is dropped by the repository.
CREATE TRIGGER check_comment_thread BEFORE INSERT ON comments
WHEN NEW.parent_id IS NOT NULL AND (
    NOT EXISTS (SELECT 1 FROM comments WHERE id = NEW.parent_id
        AND parent_id IS NULL AND post_id = NEW.post_id)
    OR (NEW.in_reply_to_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM comments WHERE id = NEW.in_reply_to_id
            AND parent_id = NEW.parent_id AND status <> 'deleted'))
) BEGIN
    SELECT RAISE(ABORT, 'Invalid comment thread');
END;

CREATE TABLE comment_likes (
    comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES member_profile(id) ON DELETE CASCADE,
    score INTEGER NOT NULL CHECK (score IN (-1, 1)),
    PRIMARY KEY (comment_id, member_id)
);
CREATE INDEX comment_votes_member ON comment_likes(member_id);

CREATE TABLE comment_reports (
    comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    member_id TEXT REFERENCES member_profile(id) ON DELETE SET NULL,
    UNIQUE (comment_id, member_id)
);
CREATE INDEX comment_reports_member ON comment_reports(member_id);

UPDATE public_revision SET value = hex(randomblob(16));
