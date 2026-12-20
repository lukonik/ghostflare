-- Keep the original owner's credential, role and sessions. Old owners without
-- a saved slug still use the original derived slug until a profile edit.
ALTER TABLE staff_user ADD COLUMN slug TEXT;
CREATE UNIQUE INDEX staff_slug ON staff_user(slug);

-- The roles API lists integration roles too. Only staff roles can be invited.
CREATE TABLE staff_role (
    id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(12)))),
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
INSERT INTO staff_role (name, description) VALUES
    ('Administrator', 'Administrators'),
    ('Editor', 'Editors'),
    ('Author', 'Authors'),
    ('Contributor', 'Contributors'),
    ('Owner', 'Blog Owner'),
    ('Admin Integration', 'External Apps'),
    ('Self-Serve Migration Integration', 'Internal Integration for the Self-Serve migration tool'),
    ('DB Backup Integration', 'Internal DB Backup Client'),
    ('Scheduler Integration', 'Internal Scheduler Client'),
    ('Super Editor', 'Super Editor');

CREATE TABLE staff_invite (
    id TEXT PRIMARY KEY NOT NULL,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    role TEXT NOT NULL REFERENCES staff_role(name)
        CHECK (role IN ('Administrator','Editor','Super Editor','Author','Contributor')),
    digest TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK (status IN ('pending','sent')),
    expires INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
