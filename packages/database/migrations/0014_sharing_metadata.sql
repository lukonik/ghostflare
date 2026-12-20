-- Keep metadata on the same versioned row as the content it describes.
ALTER TABLE tags ADD COLUMN meta_title TEXT CHECK (length(meta_title) <= 300);
ALTER TABLE tags ADD COLUMN meta_description TEXT CHECK (length(meta_description) <= 500);
ALTER TABLE tags ADD COLUMN og_title TEXT CHECK (length(og_title) <= 300);
ALTER TABLE tags ADD COLUMN og_description TEXT CHECK (length(og_description) <= 500);
ALTER TABLE tags ADD COLUMN twitter_title TEXT CHECK (length(twitter_title) <= 300);
ALTER TABLE tags ADD COLUMN twitter_description TEXT CHECK (length(twitter_description) <= 500);
ALTER TABLE tags ADD COLUMN canonical_url TEXT CHECK (length(canonical_url) <= 2000);
ALTER TABLE tags ADD COLUMN og_image TEXT CHECK (length(og_image) <= 2000);
ALTER TABLE tags ADD COLUMN twitter_image TEXT CHECK (length(twitter_image) <= 2000);

ALTER TABLE posts ADD COLUMN meta_title TEXT CHECK (length(meta_title) <= 300);
ALTER TABLE posts ADD COLUMN meta_description TEXT CHECK (length(meta_description) <= 500);
ALTER TABLE posts ADD COLUMN og_title TEXT CHECK (length(og_title) <= 300);
ALTER TABLE posts ADD COLUMN og_description TEXT CHECK (length(og_description) <= 500);
ALTER TABLE posts ADD COLUMN twitter_title TEXT CHECK (length(twitter_title) <= 300);
ALTER TABLE posts ADD COLUMN twitter_description TEXT CHECK (length(twitter_description) <= 500);
ALTER TABLE posts ADD COLUMN canonical_url TEXT CHECK (length(canonical_url) <= 2000);
ALTER TABLE posts ADD COLUMN og_image TEXT CHECK (length(og_image) <= 2000);
ALTER TABLE posts ADD COLUMN twitter_image TEXT CHECK (length(twitter_image) <= 2000);

-- Preserve 0012's byte budget, including space for the publishing Owner.
ALTER TABLE posts ADD COLUMN custom_excerpt TEXT CHECK (length(custom_excerpt) <= 300)
    CONSTRAINT post_size_with_metadata CHECK (
        octet_length(id) + octet_length(uuid) + octet_length(title) + octet_length(slug) +
        octet_length(author_id) + octet_length(lexical) + octet_length(html) +
        octet_length(visibility) + octet_length(status) + octet_length(created_at) +
        octet_length(updated_at) + octet_length(coalesce(published_at, '')) +
        max(octet_length(coalesce(published_by, '')), CASE WHEN status = 'scheduled' THEN 24 ELSE 0 END) +
        octet_length(coalesce(feature_image, '')) + octet_length(coalesce(feature_image_alt, '')) +
        octet_length(coalesce(meta_title, '')) + octet_length(coalesce(meta_description, '')) +
        octet_length(coalesce(og_title, '')) + octet_length(coalesce(og_description, '')) +
        octet_length(coalesce(twitter_title, '')) + octet_length(coalesce(twitter_description, '')) +
        octet_length(coalesce(canonical_url, '')) + octet_length(coalesce(og_image, '')) +
        octet_length(coalesce(twitter_image, '')) +
        octet_length(coalesce(custom_excerpt, '')) <= 1999900
    );

UPDATE public_revision SET value = hex(randomblob(16));
