-- Source can feature existing articles without changing their publication dates.
ALTER TABLE posts ADD COLUMN featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1));
UPDATE public_revision SET value = hex(randomblob(16));
