ALTER TABLE publication ADD COLUMN members_support_address TEXT NOT NULL DEFAULT 'noreply';

-- Public settings now include the stored address and its resolved form.
UPDATE public_revision SET value = hex(randomblob(16));
