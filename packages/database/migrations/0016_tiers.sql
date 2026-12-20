-- Add tiers to the visibility constraint. Preserve the 0014 column order,
-- byte limits and related rows, including pending deliveries.
CREATE TABLE posts_next (
    id TEXT PRIMARY KEY NOT NULL,
    uuid TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    author_id TEXT NOT NULL,
    lexical TEXT NOT NULL CHECK (json_valid(lexical)),
    html TEXT NOT NULL,
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'members', 'paid', 'tiers')),
    status TEXT NOT NULL CHECK (status IN ('draft', 'scheduled', 'published')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    published_at TEXT,
    published_by TEXT,
    type TEXT NOT NULL DEFAULT 'post' CHECK (type IN ('post', 'page')),
    show_title_and_feature_image INTEGER NOT NULL DEFAULT 1 CHECK (show_title_and_feature_image IN (0, 1)),
    feature_image TEXT CHECK (length(feature_image) <= 2000),
    feature_image_alt TEXT CHECK (length(feature_image_alt) <= 191)
    CONSTRAINT post_size_with_image CHECK (
        (feature_image IS NULL AND feature_image_alt IS NULL) OR
        octet_length(id) + octet_length(uuid) + octet_length(title) + octet_length(slug) +
        octet_length(author_id) + octet_length(lexical) + octet_length(html) +
        octet_length(visibility) + octet_length(status) + octet_length(created_at) +
        octet_length(updated_at) + octet_length(coalesce(published_at, '')) +
        max(octet_length(coalesce(published_by, '')), CASE WHEN status = 'scheduled' THEN 24 ELSE 0 END) +
        octet_length(coalesce(feature_image, '')) + octet_length(coalesce(feature_image_alt, '')) <= 1999900
    ),
    featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
    meta_title TEXT CHECK (length(meta_title) <= 300),
    meta_description TEXT CHECK (length(meta_description) <= 500),
    og_title TEXT CHECK (length(og_title) <= 300),
    og_description TEXT CHECK (length(og_description) <= 500),
    twitter_title TEXT CHECK (length(twitter_title) <= 300),
    twitter_description TEXT CHECK (length(twitter_description) <= 500),
    canonical_url TEXT CHECK (length(canonical_url) <= 2000),
    og_image TEXT CHECK (length(og_image) <= 2000),
    twitter_image TEXT CHECK (length(twitter_image) <= 2000),
    custom_excerpt TEXT CHECK (length(custom_excerpt) <= 300)
    CONSTRAINT post_size_with_metadata CHECK (
        octet_length(id) + octet_length(uuid) + octet_length(title) + octet_length(slug) +
        octet_length(author_id) + octet_length(lexical) + octet_length(html) +
        octet_length(visibility) + octet_length(status) + octet_length(created_at) +
        octet_length(updated_at) + octet_length(coalesce(published_at, '')) +
        max(octet_length(coalesce(published_by, '')), CASE WHEN status = 'scheduled' THEN 24 ELSE 0 END) +
        octet_length(coalesce(feature_image, '')) + octet_length(coalesce(feature_image_alt, '')) +
        octet_length(coalesce(meta_title, '')) + octet_length(coalesce(meta_description, '')) +
        octet_length(coalesce(og_title, '')) + octet_length(coalesce(og_description, '')) +
        octet_length(coalesce(twitter_title, '')) + octet_length(coalesce(twitter_description, '')) +
        octet_length(coalesce(canonical_url, '')) + octet_length(coalesce(og_image, '')) +
        octet_length(coalesce(twitter_image, '')) +
        octet_length(coalesce(custom_excerpt, '')) <= 1999900
    ),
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

CREATE TABLE tiers (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(12)))),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 191),
    slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 1 AND 191),
    type TEXT NOT NULL CHECK (type IN ('free', 'paid')),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'none')),
    description TEXT CHECK (length(description) <= 191),
    welcome_page_url TEXT,
    benefits TEXT NOT NULL DEFAULT '[]' CHECK (json_type(benefits) = 'array'),
    trial_days INTEGER NOT NULL DEFAULT 0 CHECK (trial_days >= 0),
    currency TEXT,
    monthly_price INTEGER,
    yearly_price INTEGER,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT,
    CHECK ((type = 'free' AND currency IS NULL AND monthly_price IS NULL AND yearly_price IS NULL AND trial_days = 0)
        OR (type = 'paid' AND length(currency) IS 3 AND monthly_price IS NOT NULL AND yearly_price IS NOT NULL
            AND monthly_price BETWEEN 1 AND 9999999999 AND yearly_price BETWEEN 1 AND 9999999999))
);
CREATE UNIQUE INDEX single_free_tier ON tiers(type) WHERE type = 'free';
INSERT INTO tiers (name, slug, type, currency, monthly_price, yearly_price, updated_at)
VALUES ('Free', 'free', 'free', NULL, NULL, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
       (coalesce((SELECT substr(title, 1, 191) FROM publication WHERE id = 1 AND length(trim(title)) > 0), 'Default Product'),
        'default-product', 'paid', 'USD', 500, 5000, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
CREATE TRIGGER publication_name_tier AFTER INSERT ON publication
WHEN length(trim(NEW.title)) > 0 BEGIN
    UPDATE tiers SET name = substr(NEW.title, 1, 191) WHERE slug = 'default-product';
END;

-- Ghost allows one non-Stripe complimentary product per member. Archiving
-- a tier prevents new grants without taking access away from existing readers.
CREATE TABLE member_tiers (
    member_uuid TEXT PRIMARY KEY NOT NULL REFERENCES member_profile(uuid) ON DELETE CASCADE,
    tier_id TEXT NOT NULL REFERENCES tiers(id),
    granted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX tier_members ON member_tiers(tier_id, member_uuid);
CREATE TRIGGER check_grant BEFORE INSERT ON member_tiers
WHEN NOT EXISTS (SELECT 1 FROM member_tiers WHERE member_uuid = NEW.member_uuid AND tier_id = NEW.tier_id)
BEGIN
    SELECT CASE
        WHEN NOT EXISTS (SELECT 1 FROM tiers WHERE id = NEW.tier_id AND type = 'paid')
            THEN RAISE(ABORT, 'Unknown paid tier')
        WHEN EXISTS (SELECT 1 FROM tiers WHERE id = NEW.tier_id AND active = 0)
            THEN RAISE(ABORT, 'Cannot use archived Tiers')
    END;
END;

-- Keep the product transitions for member history. An unchanged assignment
-- makes no write, and a switch removes the old product and adds the new one.
CREATE TABLE member_tier_events (
    id INTEGER PRIMARY KEY,
    member_uuid TEXT NOT NULL REFERENCES member_profile(uuid) ON DELETE CASCADE,
    tier_id TEXT NOT NULL REFERENCES tiers(id),
    action TEXT NOT NULL CHECK (action IN ('added', 'removed')),
    created_at INTEGER NOT NULL DEFAULT (unixepoch('subsec') * 1000)
);
CREATE TRIGGER member_tier_added AFTER INSERT ON member_tiers BEGIN
    INSERT INTO member_tier_events (member_uuid, tier_id, action)
    VALUES (NEW.member_uuid, NEW.tier_id, 'added');
END;
CREATE TRIGGER member_tier_changed AFTER UPDATE OF tier_id ON member_tiers
WHEN OLD.tier_id <> NEW.tier_id BEGIN
    INSERT INTO member_tier_events (member_uuid, tier_id, action)
    VALUES (OLD.member_uuid, OLD.tier_id, 'removed'), (NEW.member_uuid, NEW.tier_id, 'added');
END;
CREATE TRIGGER member_tier_removed AFTER DELETE ON member_tiers
WHEN EXISTS (SELECT 1 FROM member_profile WHERE uuid = OLD.member_uuid) BEGIN
    INSERT INTO member_tier_events (member_uuid, tier_id, action)
    VALUES (OLD.member_uuid, OLD.tier_id, 'removed');
END;

CREATE TABLE posts_tiers (
    post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    tier_id TEXT NOT NULL REFERENCES tiers(id),
    sort_order INTEGER NOT NULL,
    PRIMARY KEY (post_id, tier_id)
);
CREATE TRIGGER check_post_tier BEFORE INSERT ON posts_tiers
WHEN NOT EXISTS (SELECT 1 FROM tiers WHERE id = NEW.tier_id AND type = 'paid')
BEGIN
    SELECT RAISE(ABORT, 'Unknown paid tier');
END;

-- Post assignments share the versioned post write. Changing the directory
-- also changes the public list of tiers independently of any post.
CREATE TRIGGER tier_added AFTER INSERT ON tiers BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;
CREATE TRIGGER tier_changed AFTER UPDATE ON tiers BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;
UPDATE public_revision SET value = hex(randomblob(16));
