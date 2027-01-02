-- Existing staff and new invitations start with Recommendations enabled.
ALTER TABLE staff_user ADD COLUMN recommendation_notifications INTEGER NOT NULL DEFAULT 1
    CHECK (recommendation_notifications IN (0, 1));
