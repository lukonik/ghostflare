-- A scheduled post remembers a list, not an edition or a set of recipients.
-- Existing web schedules and legacy pending emails have no such selection.
CREATE TABLE scheduled_newsletters (
    post_id TEXT PRIMARY KEY NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    newsletter_id TEXT NOT NULL REFERENCES newsletters(id)
);
CREATE INDEX scheduled_newsletter_list ON scheduled_newsletters(newsletter_id);

-- On publication the edition takes over in the same transaction. A return
-- to draft must not cause an unrelated future publication to send mail.
CREATE TRIGGER release_scheduled_newsletter AFTER UPDATE OF status ON posts
WHEN OLD.status = 'scheduled' AND NEW.status <> 'scheduled' BEGIN
    DELETE FROM scheduled_newsletters WHERE post_id = NEW.id;
END;
