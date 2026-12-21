-- Editions sent before this upgrade had no open or click tracking.
ALTER TABLE post_emails ADD COLUMN track_opens INTEGER NOT NULL DEFAULT 0 CHECK (track_opens IN (0,1));
ALTER TABLE post_emails ADD COLUMN track_clicks INTEGER NOT NULL DEFAULT 0 CHECK (track_clicks IN (0,1));
ALTER TABLE post_emails ADD COLUMN delivered_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE post_emails ADD COLUMN opened_count INTEGER NOT NULL DEFAULT 0;
-- failed_count is reserved for retryable submission failures.
ALTER TABLE post_emails ADD COLUMN delivery_failed_count INTEGER NOT NULL DEFAULT 0;
CREATE INDEX newsletter_reports ON post_emails(newsletter_id, post_id);

ALTER TABLE newsletter_recipients ADD COLUMN delivered_at TEXT;
ALTER TABLE newsletter_recipients ADD COLUMN opened_at TEXT;
ALTER TABLE newsletter_recipients ADD COLUMN failed_at TEXT;

-- Each first timestamp and the corresponding count commit together. Events
-- do not change submission status, retry eligibility or claim deadlines.
CREATE TRIGGER newsletter_event AFTER UPDATE OF delivered_at, opened_at, failed_at
ON newsletter_recipients BEGIN
    UPDATE post_emails SET
        delivered_count = delivered_count + (OLD.delivered_at IS NULL AND NEW.delivered_at IS NOT NULL),
        opened_count = opened_count + (OLD.opened_at IS NULL AND NEW.opened_at IS NOT NULL),
        delivery_failed_count = delivery_failed_count + (OLD.failed_at IS NULL AND NEW.failed_at IS NOT NULL)
    WHERE id = NEW.email_id;
END;

CREATE TABLE newsletter_links (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(12)))),
    email_id TEXT NOT NULL REFERENCES post_emails(id) ON DELETE CASCADE,
    destination TEXT NOT NULL CHECK (length(destination) BETWEEN 1 AND 2000),
    occurrence INTEGER NOT NULL CHECK (occurrence BETWEEN 1 AND 200),
    UNIQUE (email_id, destination, occurrence)
);

-- Post and per-link reports count distinct members. The first visit is
-- sufficient for both. As in Ghost, deleting a member removes their clicks.
CREATE TABLE newsletter_clicks (
    link_id TEXT NOT NULL REFERENCES newsletter_links(id) ON DELETE CASCADE,
    member_uuid TEXT NOT NULL REFERENCES member_profile(uuid) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (link_id, member_uuid)
);
CREATE INDEX newsletter_member_clicks ON newsletter_clicks(member_uuid);
