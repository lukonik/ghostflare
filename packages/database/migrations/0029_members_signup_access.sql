-- Existing publications permitted ordinary free signup before this setting.
ALTER TABLE publication ADD COLUMN members_signup_access TEXT NOT NULL DEFAULT 'all'
    CHECK (members_signup_access IN ('all', 'paid', 'invite', 'none'));

-- The keyed settings response now includes the policy and calculated flags.
UPDATE public_revision SET value = hex(randomblob(16));
