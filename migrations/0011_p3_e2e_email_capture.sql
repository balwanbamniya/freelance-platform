CREATE TABLE `e2e_email_outbox` (
  `id` text PRIMARY KEY NOT NULL,
  `template` text NOT NULL,
  `recipient_email` text NOT NULL,
  `delivery_url` text NOT NULL,
  `idempotency_key` text NOT NULL,
  `created_at` integer NOT NULL,
  CONSTRAINT `e2e_email_outbox_template_check` CHECK(`template` in ('magic-link','proposal-ready')),
  CONSTRAINT `e2e_email_outbox_recipient_check` CHECK(`recipient_email` = lower(trim(`recipient_email`)) and `recipient_email` like '%@example.test')
);
CREATE UNIQUE INDEX `e2e_email_outbox_idempotency_unique` ON `e2e_email_outbox` (`idempotency_key`);
CREATE INDEX `e2e_email_outbox_recipient_created_at_idx` ON `e2e_email_outbox` (`recipient_email`,`created_at`);

CREATE TABLE `e2e_email_failures` (
  `recipient_email` text PRIMARY KEY NOT NULL,
  `failed_at` integer NOT NULL,
  CONSTRAINT `e2e_email_failures_recipient_check` CHECK(`recipient_email` = lower(trim(`recipient_email`)) and `recipient_email` like '%@example.test')
);
