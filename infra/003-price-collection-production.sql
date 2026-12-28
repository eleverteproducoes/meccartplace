-- Target exclusively meccartplace-traffic; after separate production authorization. Additive, no historical backfill.
CREATE TABLE IF NOT EXISTS price_collection_attempts (
 product_id TEXT NOT NULL,
 affiliate_link TEXT NOT NULL,
 executor TEXT NOT NULL CHECK(executor IN ('windows','termux','other')),
 attempted_at INTEGER NOT NULL,
 result TEXT NOT NULL CHECK(result IN ('ok','error')),
 error_code TEXT NOT NULL DEFAULT '',
 valid_at INTEGER,
 observation_id TEXT,
 listing_id TEXT,
 PRIMARY KEY(product_id,affiliate_link,executor)
);
