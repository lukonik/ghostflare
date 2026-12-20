-- A write that affects readers must make all old listing and detail keys
-- unreachable in the same transaction, even if a previous fill is in flight.
CREATE TABLE public_revision (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    value TEXT NOT NULL
);
INSERT INTO public_revision VALUES (1, hex(randomblob(16)));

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

CREATE TRIGGER site_created AFTER INSERT ON publication
BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;

CREATE TRIGGER site_changed AFTER UPDATE ON publication
BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;

CREATE TRIGGER author_renamed AFTER UPDATE OF name ON staff_user
BEGIN
    UPDATE public_revision SET value = hex(randomblob(16));
END;
