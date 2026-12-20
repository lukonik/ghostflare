ALTER TABLE posts ADD COLUMN feature_image TEXT CHECK (length(feature_image) <= 2000);

-- Extend 0011's byte budget without rebuilding posts and its foreign keys.
-- Scheduled rows still need room for the publisher when the tick fires.
ALTER TABLE posts ADD COLUMN feature_image_alt TEXT CHECK (length(feature_image_alt) <= 191)
    CONSTRAINT post_size_with_image CHECK (
        (feature_image IS NULL AND feature_image_alt IS NULL) OR
        octet_length(id) + octet_length(uuid) + octet_length(title) + octet_length(slug) +
        octet_length(author_id) + octet_length(lexical) + octet_length(html) +
        octet_length(visibility) + octet_length(status) + octet_length(created_at) +
        octet_length(updated_at) + octet_length(coalesce(published_at, '')) +
        max(octet_length(coalesce(published_by, '')), CASE WHEN status = 'scheduled' THEN 24 ELSE 0 END) +
        octet_length(coalesce(feature_image, '')) + octet_length(coalesce(feature_image_alt, '')) <= 1999900
    );

-- Previously cached public responses lack the new metadata fields.
UPDATE public_revision SET value = hex(randomblob(16));
