-- The public revision trigger covers visibility, code and other settings in
-- the same write. Upgraded sites remain public until explicitly enabled.
ALTER TABLE publication ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0
    CHECK (is_private IN (0, 1));
ALTER TABLE publication ADD COLUMN password TEXT DEFAULT ''
    CHECK (length(password) <= 65535);
ALTER TABLE publication ADD COLUMN public_hash TEXT
    CHECK (length(public_hash) = 30 AND public_hash NOT GLOB '*[^0-9a-f]*');

-- The private feed URL is independent of both code rotation and Content keys.
UPDATE publication SET public_hash = lower(hex(randomblob(15)));
CREATE TRIGGER publication_feed_hash AFTER INSERT ON publication
WHEN new.public_hash IS NULL
BEGIN
    UPDATE publication SET public_hash = lower(hex(randomblob(15))) WHERE id = new.id;
END;
