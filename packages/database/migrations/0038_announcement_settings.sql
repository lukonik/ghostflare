-- Only Admin reads these fields. Existing publications have no notice or audience.
-- Admin validates content length including presentation sequences, as for locale.
ALTER TABLE publication ADD COLUMN announcement_content TEXT;
ALTER TABLE publication ADD COLUMN announcement_visibility TEXT NOT NULL DEFAULT '[]'
    CHECK (length(announcement_visibility) <= 65535 AND
           json_valid(announcement_visibility) AND json_type(announcement_visibility) = 'array');
ALTER TABLE publication ADD COLUMN announcement_background TEXT NOT NULL DEFAULT 'dark'
    CHECK (announcement_background IN ('accent', 'dark', 'light'));
