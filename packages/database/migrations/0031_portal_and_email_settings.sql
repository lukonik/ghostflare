-- Nobody disables the Admin controls without changing these saved preferences.
ALTER TABLE publication ADD COLUMN portal_name INTEGER NOT NULL DEFAULT 1
    CHECK (portal_name IN (0, 1));
ALTER TABLE publication ADD COLUMN editor_default_email_recipients TEXT NOT NULL DEFAULT 'visibility'
    CHECK (editor_default_email_recipients IN ('disabled', 'visibility', 'filter'));
ALTER TABLE publication ADD COLUMN editor_default_email_recipients_filter TEXT DEFAULT 'all'
    CHECK (length(editor_default_email_recipients_filter) <= 65535);

-- The keyed settings response includes the name option and recipient mode.
UPDATE public_revision SET value = hex(randomblob(16));
