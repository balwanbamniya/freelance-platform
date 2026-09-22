CREATE TABLE `notification_deliveries` (
  `id` text PRIMARY KEY NOT NULL, `workspace_id` text NOT NULL, `project_id` text,
  `recipient_user_id` text, `recipient_email` text NOT NULL, `template` text NOT NULL,
  `resource_path` text NOT NULL, `idempotency_key` text NOT NULL, `state` text NOT NULL DEFAULT 'PENDING',
  `attempt_count` integer NOT NULL DEFAULT 0, `last_attempt_at` integer, `sent_at` integer,
  `failure_code` text, `created_at` integer NOT NULL, `updated_at` integer NOT NULL,
  FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE cascade,
  CONSTRAINT `notification_deliveries_state_check` CHECK(`state` in ('PENDING','SENDING','SENT','FAILED')),
  CONSTRAINT `notification_deliveries_recipient_email_check` CHECK(`recipient_email` = lower(trim(`recipient_email`)))
);
CREATE UNIQUE INDEX `notification_deliveries_idempotency_unique` ON `notification_deliveries` (`idempotency_key`);
CREATE INDEX `notification_deliveries_workspace_state_created_idx` ON `notification_deliveries` (`workspace_id`,`state`,`created_at`);
