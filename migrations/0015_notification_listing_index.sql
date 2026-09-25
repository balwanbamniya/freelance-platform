-- Supports the owner notification log: WHERE workspace_id = ? ORDER BY created_at DESC.
CREATE INDEX `notification_deliveries_workspace_created_idx` ON `notification_deliveries` (`workspace_id`,`created_at`);
