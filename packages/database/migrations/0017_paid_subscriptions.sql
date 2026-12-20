-- Customer links are provisioned separately. A webhook cannot choose a member
-- by email or grant a free tier as paid access.
CREATE TABLE stripe_customers (
    customer_id TEXT PRIMARY KEY NOT NULL,
    member_id TEXT NOT NULL REFERENCES member_profile(id) ON DELETE CASCADE,
    UNIQUE (customer_id, member_id)
);
CREATE INDEX member_customers ON stripe_customers(member_id);

CREATE TABLE stripe_products (
    product_id TEXT PRIMARY KEY NOT NULL,
    tier_id TEXT NOT NULL REFERENCES tiers(id),
    UNIQUE (product_id, tier_id)
);
CREATE TRIGGER check_paid_product BEFORE INSERT ON stripe_products
WHEN NOT EXISTS (SELECT 1 FROM tiers WHERE id = NEW.tier_id AND type = 'paid') BEGIN
    SELECT RAISE(ABORT, 'Unknown paid tier');
END;
CREATE TRIGGER prevent_product_reassignment BEFORE UPDATE OF tier_id ON stripe_products
WHEN NEW.tier_id <> OLD.tier_id BEGIN
    SELECT RAISE(ABORT, 'Cannot transfer a product to a different tier');
END;

-- ProductRepository.getDefaultProduct limits the paid active directory
-- to its first entry in Product.orderDefaultRaw (lowest monthly price).
CREATE VIEW stripe_default_tier AS
    SELECT id AS tier_id FROM tiers WHERE type = 'paid' AND active
    ORDER BY monthly_price, rowid LIMIT 1;

-- A price stays with its product, including when more prices are discovered.
CREATE TABLE stripe_prices (
    price_id TEXT PRIMARY KEY NOT NULL,
    product_id TEXT NOT NULL,
    id TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(12)))),
    UNIQUE (price_id, product_id)
);

-- The composite keys check both links again at write time. Keep the
-- historical price independent of subsequent edits to the tier directory.
CREATE TABLE stripe_subscriptions (
    subscription_id TEXT PRIMARY KEY NOT NULL,
    version TEXT NOT NULL,
    customer_id TEXT NOT NULL,
    member_id TEXT NOT NULL,
    price_id TEXT NOT NULL,
    tier_id TEXT,
    product_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active','trialing','unpaid','past_due',
        'canceled','incomplete','incomplete_expired','paused')),
    entitled INTEGER GENERATED ALWAYS AS (tier_id IS NOT NULL AND status IN ('active','trialing','unpaid','past_due')) VIRTUAL,
    start_date TEXT NOT NULL,
    current_period_end TEXT NOT NULL,
    cancel_at_period_end INTEGER NOT NULL CHECK (cancel_at_period_end IN (0,1)),
    cancellation_reason TEXT,
    nickname TEXT,
    interval TEXT NOT NULL CHECK (interval IN ('day','week','month','year')),
    currency TEXT NOT NULL CHECK (length(currency) = 3),
    amount INTEGER CHECK (amount >= 0),
    FOREIGN KEY (customer_id, member_id) REFERENCES stripe_customers(customer_id, member_id) ON DELETE CASCADE,
    FOREIGN KEY (product_id, tier_id) REFERENCES stripe_products(product_id, tier_id),
    FOREIGN KEY (price_id, product_id) REFERENCES stripe_prices(price_id, product_id)
);
CREATE INDEX member_subscriptions ON stripe_subscriptions(member_id, tier_id);

-- BEFORE INSERT also runs for the guarded upsert. Verify the selected
-- product or fallback again, including any changes while fetching. If no
-- default exists, only an existing subscription can lose its old access.
CREATE TRIGGER check_subscription_product BEFORE INSERT ON stripe_subscriptions
WHEN NEW.tier_id IS NOT coalesce(
        (SELECT tier_id FROM stripe_products WHERE product_id = NEW.product_id),
        (SELECT tier_id FROM stripe_default_tier))
    OR (NEW.tier_id IS NULL AND NOT EXISTS (
        SELECT 1 FROM stripe_subscriptions WHERE subscription_id = NEW.subscription_id))
BEGIN
    SELECT RAISE(ABORT, 'Unknown or changed subscription product');
END;
CREATE TRIGGER link_subscription_product BEFORE INSERT ON stripe_subscriptions
WHEN NEW.tier_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM stripe_products WHERE product_id = NEW.product_id)
BEGIN
    INSERT INTO stripe_products (product_id, tier_id)
    SELECT NEW.product_id, tier_id FROM stripe_default_tier WHERE tier_id = NEW.tier_id;
END;
CREATE TRIGGER link_subscription_price BEFORE INSERT ON stripe_subscriptions BEGIN
    INSERT INTO stripe_prices (price_id, product_id) VALUES (NEW.price_id, NEW.product_id)
    ON CONFLICT (price_id) DO NOTHING;
END;

-- Each changed provider snapshot has one local version, even if a retry
-- of an older event discovers the change. Keep no raw webhook bodies.
CREATE TABLE stripe_events (
    version TEXT PRIMARY KEY NOT NULL,
    event_id TEXT NOT NULL,
    created INTEGER NOT NULL,
    subscription_id TEXT NOT NULL REFERENCES stripe_subscriptions(subscription_id) ON DELETE CASCADE,
    price_id TEXT NOT NULL,
    status TEXT NOT NULL,
    cancel_at_period_end INTEGER NOT NULL,
    current_period_end TEXT NOT NULL
);
CREATE INDEX subscription_history ON stripe_events(subscription_id);

CREATE VIEW stripe_access AS
    SELECT p.uuid AS member_uuid, s.tier_id, s.subscription_id
    FROM stripe_subscriptions s JOIN member_profile p ON p.id = s.member_id
    WHERE s.entitled;
CREATE VIEW member_access AS
    SELECT member_uuid, tier_id FROM member_tiers
    UNION ALL SELECT member_uuid, tier_id FROM stripe_access;

-- Record actual tier transitions. Replacing a comp with a paid subscription
-- for the same tier or ending one of two subscriptions preserves access.
DROP TRIGGER member_tier_removed;
CREATE TRIGGER member_tier_removed AFTER DELETE ON member_tiers
WHEN EXISTS (SELECT 1 FROM member_profile WHERE uuid = OLD.member_uuid)
    AND NOT EXISTS (SELECT 1 FROM stripe_access WHERE member_uuid = OLD.member_uuid AND tier_id = OLD.tier_id)
BEGIN
    INSERT INTO member_tier_events (member_uuid, tier_id, action)
    VALUES (OLD.member_uuid, OLD.tier_id, 'removed');
END;

CREATE TRIGGER paid_tier_added AFTER INSERT ON stripe_subscriptions WHEN NEW.entitled BEGIN
    INSERT INTO member_tier_events (member_uuid, tier_id, action)
    SELECT uuid, NEW.tier_id, 'added' FROM member_profile p WHERE id = NEW.member_id
        AND NOT EXISTS (SELECT 1 FROM member_tiers WHERE member_uuid = p.uuid AND tier_id = NEW.tier_id)
        AND NOT EXISTS (SELECT 1 FROM stripe_access WHERE member_uuid = p.uuid
            AND tier_id = NEW.tier_id AND subscription_id <> NEW.subscription_id);
END;

CREATE TRIGGER paid_tier_changed AFTER UPDATE ON stripe_subscriptions
WHEN NEW.entitled AND (NOT OLD.entitled OR OLD.tier_id <> NEW.tier_id) BEGIN
    INSERT INTO member_tier_events (member_uuid, tier_id, action)
    SELECT uuid, NEW.tier_id, 'added' FROM member_profile p WHERE id = NEW.member_id
        AND NOT EXISTS (SELECT 1 FROM member_tiers WHERE member_uuid = p.uuid AND tier_id = NEW.tier_id)
        AND NOT EXISTS (SELECT 1 FROM stripe_access WHERE member_uuid = p.uuid
            AND tier_id = NEW.tier_id AND subscription_id <> NEW.subscription_id);
END;

CREATE TRIGGER paid_tier_removed AFTER UPDATE ON stripe_subscriptions
WHEN OLD.entitled AND (NOT NEW.entitled OR OLD.tier_id <> NEW.tier_id) BEGIN
    INSERT INTO member_tier_events (member_uuid, tier_id, action)
    SELECT uuid, OLD.tier_id, 'removed' FROM member_profile p WHERE id = OLD.member_id
        AND NOT EXISTS (SELECT 1 FROM member_access WHERE member_uuid = p.uuid AND tier_id = OLD.tier_id);
END;
