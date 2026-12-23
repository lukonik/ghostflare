-- Earlier directories stored no creation or edit time. Record the upgrade
-- once, preserving the existing IDs, subscriptions and event history.
ALTER TABLE newsletters ADD COLUMN sender_email TEXT;
ALTER TABLE newsletters ADD COLUMN created_at TEXT;
ALTER TABLE newsletters ADD COLUMN updated_at TEXT;
UPDATE newsletters SET created_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP;

-- SQLite cannot add a CURRENT_TIMESTAMP default to a populated table.
CREATE TRIGGER newsletter_created AFTER INSERT ON newsletters
WHEN NEW.created_at IS NULL OR NEW.updated_at IS NULL BEGIN
    UPDATE newsletters SET created_at = coalesce(NEW.created_at, CURRENT_TIMESTAMP),
        updated_at = coalesce(NEW.updated_at, NEW.created_at, CURRENT_TIMESTAMP)
    WHERE id = NEW.id;
END;

CREATE TRIGGER newsletter_updated AFTER UPDATE OF
    name, slug, description, status, visibility, subscribe_on_signup, sort_order, sender_email
ON newsletters WHEN NEW.updated_at IS OLD.updated_at BEGIN
    UPDATE newsletters SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;
