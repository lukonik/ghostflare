-- Suppression is independent of newsletter consent. Profile edits and new
-- subscriptions must not re-enable delivery to a disabled address.
ALTER TABLE member_profile ADD COLUMN email_disabled INTEGER NOT NULL DEFAULT 0
    CHECK (email_disabled IN (0, 1));

-- Version the email subject with the post. Preserve the 0016 byte limit
-- including room for the publishing Owner on a scheduled post.
ALTER TABLE posts ADD COLUMN email_subject TEXT
    CHECK (email_subject IS NULL OR (type = 'post' AND length(email_subject) <= 300))
    CONSTRAINT post_size_with_subject CHECK (
        email_subject IS NULL OR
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
        octet_length(coalesce(twitter_image, '')) + octet_length(coalesce(custom_excerpt, '')) +
        octet_length(email_subject) <= 1999900
    );
