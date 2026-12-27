-- Reports are immutable. Historical pairs have no recoverable report time.
-- Copy every row, including multiple deleted reporters on the same comment.
CREATE TABLE comment_reports_next (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(12)))),
    comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    member_id TEXT REFERENCES member_profile(id) ON DELETE SET NULL,
    created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (comment_id, member_id)
);
INSERT INTO comment_reports_next (comment_id, member_id, created_at)
    SELECT comment_id, member_id, NULL FROM comment_reports;
DROP TABLE comment_reports;
ALTER TABLE comment_reports_next RENAME TO comment_reports;
CREATE INDEX comment_reports_member ON comment_reports(member_id);
CREATE INDEX comment_reports_recent ON comment_reports(comment_id, created_at, id);

-- Keep the reporter's transient UUID separate from Better Auth identifiers.
-- Ghost records the first comment of the latest publication day (UTC here).
CREATE TABLE member_comment_activity (
    member_id TEXT PRIMARY KEY NOT NULL REFERENCES member_profile(id) ON DELETE CASCADE,
    transient_id TEXT NOT NULL UNIQUE DEFAULT (
        lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' ||
            substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) ||
            substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))
    ),
    last_commented_at TEXT
);
INSERT INTO member_comment_activity (member_id, last_commented_at)
    SELECT m.id, (SELECT c.created_at FROM comments c WHERE c.member_id = m.id
        ORDER BY date(c.created_at) DESC, c.created_at LIMIT 1)
    FROM member_profile m;
CREATE TRIGGER member_comment_profile AFTER INSERT ON member_profile BEGIN
    INSERT INTO member_comment_activity (member_id) VALUES (NEW.id);
END;
CREATE TRIGGER member_commented AFTER INSERT ON comments WHEN NEW.member_id IS NOT NULL BEGIN
    UPDATE member_comment_activity SET last_commented_at = NEW.created_at
    WHERE member_id = NEW.member_id AND
        (last_commented_at IS NULL OR date(last_commented_at) < date(NEW.created_at));
END;

CREATE INDEX newsletter_recipient_member ON newsletter_recipients(member_uuid);
