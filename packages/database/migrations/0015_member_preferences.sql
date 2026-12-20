-- The public member UUID is the existing Better Auth user id. Staff address
-- a separate Ghost id. A staff account with the same email creates no profile.
CREATE TABLE member_profile (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(12)))),
    uuid TEXT NOT NULL UNIQUE REFERENCES member_user(id) ON DELETE CASCADE,
    expertise TEXT,
    enable_comment_notifications INTEGER NOT NULL DEFAULT 1,
    enable_updates_and_announcements INTEGER
);
INSERT INTO member_profile (uuid) SELECT id FROM member_user;
CREATE TRIGGER member_create_profile AFTER INSERT ON member_user BEGIN
    INSERT INTO member_profile (uuid) VALUES (NEW.id);
END;

CREATE TABLE newsletters (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(12)))),
    uuid TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    description TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    visibility TEXT NOT NULL DEFAULT 'members',
    subscribe_on_signup INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0
);
INSERT INTO newsletters (uuid, name, slug)
VALUES (
    lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' ||
        substr(hex(randomblob(2)), 2) || '-8' || substr(hex(randomblob(2)), 2) ||
        '-' || hex(randomblob(6))),
    coalesce((SELECT title FROM publication WHERE id = 1), 'Default Newsletter'),
    'default-newsletter'
);
-- Ghost names the default newsletter during owner setup. Changing the title
-- in Settings later leaves the newsletter name alone.
CREATE TRIGGER publication_name_newsletter AFTER INSERT ON publication BEGIN
    UPDATE newsletters SET name = NEW.title WHERE slug = 'default-newsletter';
END;

-- Pre-upgrade sign-ins did not record newsletter consent. Keep these readers
-- signed up as members without adding them to a mailing list.
CREATE TABLE member_newsletters (
    member_uuid TEXT NOT NULL REFERENCES member_profile(uuid) ON DELETE CASCADE,
    newsletter_id TEXT NOT NULL REFERENCES newsletters(id) ON DELETE CASCADE,
    PRIMARY KEY (member_uuid, newsletter_id)
);
CREATE INDEX newsletter_members ON member_newsletters(newsletter_id, member_uuid);

-- Record only real transitions, including a first subscription on signup.
CREATE TABLE member_newsletter_events (
    id INTEGER PRIMARY KEY,
    member_uuid TEXT NOT NULL REFERENCES member_profile(uuid) ON DELETE CASCADE,
    newsletter_id TEXT NOT NULL REFERENCES newsletters(id) ON DELETE CASCADE,
    subscribed INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch('subsec') * 1000)
);
CREATE TRIGGER member_subscribe AFTER INSERT ON member_newsletters BEGIN
    INSERT INTO member_newsletter_events (member_uuid, newsletter_id, subscribed)
    VALUES (NEW.member_uuid, NEW.newsletter_id, 1);
END;
CREATE TRIGGER member_unsubscribe AFTER DELETE ON member_newsletters
WHEN EXISTS (SELECT 1 FROM member_profile WHERE uuid = OLD.member_uuid)
    AND EXISTS (SELECT 1 FROM newsletters WHERE id = OLD.newsletter_id) BEGIN
    INSERT INTO member_newsletter_events (member_uuid, newsletter_id, subscribed)
    VALUES (OLD.member_uuid, OLD.newsletter_id, 0);
END;
