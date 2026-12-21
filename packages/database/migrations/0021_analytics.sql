ALTER TABLE publication ADD COLUMN web_analytics INTEGER NOT NULL DEFAULT 1
    CHECK (web_analytics IN (0, 1));

-- View rankings fill any gaps with the latest posts across all audiences.
CREATE INDEX posts_analytics_latest ON posts(type, published_at DESC, id DESC)
    WHERE status = 'published';

-- Existing cached pages predate tracking. Future toggles use site_changed.
UPDATE public_revision SET value = hex(randomblob(16));
