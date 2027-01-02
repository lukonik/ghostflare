-- Existing staff and new invitations start with Comments notices enabled.
ALTER TABLE staff_user ADD COLUMN comment_notifications INTEGER NOT NULL DEFAULT 1
    CHECK (comment_notifications IN (0, 1));
