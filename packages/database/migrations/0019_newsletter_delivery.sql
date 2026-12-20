-- Old pending rows have no verified audience or source. Preserve the
-- publication guard, but never turn those rows into deliverable mail.
CREATE TABLE post_emails_next (
    -- As in Ghost, deletion of the parent must preserve provider outcomes
    -- and the tokens required to settle requests already in flight.
    post_id TEXT PRIMARY KEY NOT NULL,
    newsletter_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending','submitting','submitted','failed')),
    id TEXT UNIQUE,
    uuid TEXT UNIQUE,
    recipient_filter TEXT,
    audience TEXT CHECK (audience IS NULL OR json_valid(audience)),
    subject TEXT,
    authors TEXT,
    tiers TEXT,
    created_at TEXT,
    updated_at TEXT,
    requested_at INTEGER CHECK (id IS NULL OR requested_at IS NOT NULL),
    preflight_email_count INTEGER NOT NULL DEFAULT 0,
    submitted_count INTEGER NOT NULL DEFAULT 0,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,
    unknown_count INTEGER NOT NULL DEFAULT 0
);
INSERT INTO post_emails_next (post_id, newsletter_id, status)
    SELECT post_id, newsletter_id, status FROM post_emails;
DROP TABLE post_emails;
ALTER TABLE post_emails_next RENAME TO post_emails;

-- Copy body fields directly. Escaping a near-limit Lexical document in
-- another JSON string or adding relations to the row can exceed 2 MB.
CREATE TABLE newsletter_content (
    email_id TEXT PRIMARY KEY NOT NULL REFERENCES post_emails(id) ON DELETE CASCADE,
    uuid TEXT NOT NULL,
    title TEXT NOT NULL,
    slug TEXT NOT NULL,
    html TEXT NOT NULL,
    lexical TEXT NOT NULL,
    visibility TEXT NOT NULL,
    feature_image TEXT,
    feature_image_alt TEXT,
    show_title_and_feature_image INTEGER NOT NULL,
    published_at TEXT NOT NULL,
    email_subject TEXT,
    custom_excerpt TEXT
);

-- A deleted or changed identity must never redirect a queued message.
-- Keep the original address for comparison even after a member leaves.
CREATE TABLE newsletter_recipients (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(12)))),
    email_id TEXT NOT NULL REFERENCES post_emails(id) ON DELETE CASCADE,
    member_uuid TEXT NOT NULL,
    address TEXT NOT NULL COLLATE NOCASE,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','submitting','submitted','failed','unknown','skipped')),
    due INTEGER DEFAULT 0,
    token TEXT UNIQUE,
    attempt INTEGER NOT NULL DEFAULT 0,
    CHECK ((due IS NOT NULL) = (status IN ('pending','submitting'))),
    CHECK ((token IS NOT NULL) = (status = 'submitting')),
    UNIQUE (email_id, member_uuid),
    UNIQUE (email_id, address)
);
CREATE INDEX newsletter_due ON post_emails(updated_at, id)
    WHERE status IN ('pending','submitting') AND id IS NOT NULL;
CREATE INDEX newsletter_claim ON newsletter_recipients(email_id, status, due);

-- The final recipient closes the job. A durable ambiguous outcome blocks
-- manual retry even if some other addresses have a known failure.
CREATE TRIGGER newsletter_progress AFTER UPDATE OF status ON newsletter_recipients BEGIN
    UPDATE post_emails SET
        submitted_count = submitted_count + (NEW.status = 'submitted'),
        skipped_count = skipped_count + (NEW.status = 'skipped'),
        unknown_count = unknown_count + (NEW.status = 'unknown'),
        failed_count = failed_count + (NEW.status = 'failed') - (OLD.status = 'failed'),
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
        status = CASE
            WHEN OLD.status = 'failed' THEN 'pending'
            WHEN EXISTS (SELECT 1 FROM newsletter_recipients WHERE email_id = NEW.email_id
                AND status IN ('pending','submitting')) THEN 'submitting'
            WHEN NEW.status IN ('failed','unknown') OR failed_count + unknown_count > 0 THEN 'failed'
            ELSE 'submitted' END
    WHERE id = NEW.email_id;
END;
