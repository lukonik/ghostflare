CREATE TABLE recommendations (
    id TEXT PRIMARY KEY NOT NULL,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    excerpt TEXT,
    featured_image TEXT,
    favicon TEXT,
    description TEXT,
    one_click_subscribe INTEGER NOT NULL DEFAULT 0 CHECK (one_click_subscribe IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT
);
CREATE INDEX recommendations_latest ON recommendations(created_at DESC);

-- Count ordering uses all events, even after a reader deletes their account.
CREATE TABLE recommendation_click_events (
    id TEXT PRIMARY KEY NOT NULL,
    recommendation_id TEXT NOT NULL REFERENCES recommendations(id) ON DELETE CASCADE,
    member_id TEXT REFERENCES member_profile(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX recommendation_clicks ON recommendation_click_events(recommendation_id);

CREATE TABLE recommendation_subscribe_events (
    id TEXT PRIMARY KEY NOT NULL,
    recommendation_id TEXT NOT NULL REFERENCES recommendations(id) ON DELETE CASCADE,
    member_id TEXT REFERENCES member_profile(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX recommendation_subscriptions ON recommendation_subscribe_events(recommendation_id);
