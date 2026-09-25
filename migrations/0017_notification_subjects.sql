-- Tracked client-facing emails (proposal links, client invites) store the record they belong to
-- so a retry can mint a fresh token instead of persisting one.
ALTER TABLE `notification_deliveries` ADD COLUMN `subject_id` text;
