-- One publication and owner per D1 database. Owner, credentials and title are
-- created in one batch. Members never share the staff account/session tables.
CREATE TABLE publication (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    title TEXT NOT NULL
);

CREATE TABLE staff_user (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    email_verified INTEGER NOT NULL DEFAULT 0,
    image TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_seen INTEGER,
    status TEXT NOT NULL,
    role TEXT NOT NULL
);
CREATE UNIQUE INDEX staff_owner ON staff_user(role) WHERE role = 'Owner';

CREATE TABLE staff_account (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES staff_user(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    password TEXT,
    access_token TEXT,
    refresh_token TEXT,
    id_token TEXT,
    access_token_expires_at INTEGER,
    refresh_token_expires_at INTEGER,
    scope TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (provider_id, account_id)
);
CREATE INDEX staff_account_user ON staff_account(user_id);

-- Only a verified session grants access. A trusted session remembers the
-- verified device after logout but still requires fresh credentials.
CREATE TABLE staff_session (
    id TEXT PRIMARY KEY NOT NULL,
    token TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES staff_user(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    origin TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','verified','trusted'))
);
CREATE INDEX staff_session_user ON staff_session(user_id);
CREATE INDEX staff_session_expiry ON staff_session(expires_at);

-- Better Auth's verification model. Ghost's per-session device challenges
-- have a separate attempt counter and share the session's deletion lifetime.
CREATE TABLE staff_verification (
    id TEXT PRIMARY KEY NOT NULL,
    identifier TEXT NOT NULL,
    value TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX staff_verification_identifier ON staff_verification(identifier);

CREATE TABLE staff_challenge (
    session_id TEXT PRIMARY KEY NOT NULL REFERENCES staff_session(id) ON DELETE CASCADE,
    digest TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL
);

CREATE TABLE staff_limit (
    key TEXT PRIMARY KEY NOT NULL,
    count INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    blocked_until INTEGER NOT NULL,
    wait_ms INTEGER NOT NULL,
    next_wait_ms INTEGER NOT NULL
);
CREATE INDEX staff_limit_expiry ON staff_limit(expires_at);
