-- Keep Ghost's product_id column for the offer's tier. Retention offers
-- are independent of any particular tier.
CREATE TABLE offers (
    id TEXT PRIMARY KEY NOT NULL,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    name TEXT NOT NULL UNIQUE,
    code TEXT NOT NULL UNIQUE CHECK (length(code) BETWEEN 1 AND 191),
    product_id TEXT REFERENCES tiers(id),
    stripe_coupon_id TEXT UNIQUE,
    interval TEXT NOT NULL CHECK (interval IN ('month', 'year')),
    currency TEXT,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'amount', 'trial')),
    discount_amount INTEGER NOT NULL,
    duration TEXT NOT NULL CHECK (duration IN ('trial', 'once', 'repeating', 'forever')),
    duration_in_months INTEGER,
    portal_title TEXT,
    portal_description TEXT,
    redemption_type TEXT NOT NULL DEFAULT 'signup' CHECK (redemption_type IN ('signup', 'retention')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT
);
CREATE INDEX offers_tier ON offers(product_id);
