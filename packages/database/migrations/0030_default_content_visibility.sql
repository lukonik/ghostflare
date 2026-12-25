-- These are creation defaults. Existing articles keep their saved audience.
ALTER TABLE publication ADD COLUMN default_content_visibility TEXT NOT NULL DEFAULT 'public'
    CHECK (length(default_content_visibility) <= 65535);
ALTER TABLE publication ADD COLUMN default_content_visibility_tiers TEXT NOT NULL DEFAULT '[]'
    CHECK (length(default_content_visibility_tiers) <= 65535);
