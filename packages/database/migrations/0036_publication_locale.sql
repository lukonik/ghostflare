ALTER TABLE publication ADD COLUMN locale TEXT NOT NULL DEFAULT 'en'
    CHECK (locale <> '');
