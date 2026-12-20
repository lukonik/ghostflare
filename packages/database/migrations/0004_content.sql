-- The publication's read-only browser key is independent of staff credentials.
CREATE TABLE content_key (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  value TEXT NOT NULL UNIQUE
);
INSERT INTO content_key(id, value) VALUES(1, lower(hex(randomblob(13))));
