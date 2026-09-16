PRAGMA defer_foreign_keys = ON;--> statement-breakpoint
CREATE TABLE `__new_inquiries` (
  `id` text PRIMARY KEY NOT NULL, `workspace_id` text NOT NULL, `contact_name` text NOT NULL,
  `contact_email` text NOT NULL, `company` text, `project_type` text NOT NULL,
  `project_summary` text NOT NULL, `requirements_json` text NOT NULL, `integrations_json` text NOT NULL,
  `design_readiness` text NOT NULL, `requires_authentication` integer NOT NULL,
  `requires_payments` integer NOT NULL, `budget_range` text NOT NULL, `timeline` text NOT NULL,
  `existing_url` text, `reference_urls_json` text NOT NULL, `score_points` integer NOT NULL,
  `score_complexity` text NOT NULL, `score_engagement` text NOT NULL, `score_reasons_json` text NOT NULL,
  `status` text DEFAULT 'INQUIRY' NOT NULL, `created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
  FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE cascade,
  CONSTRAINT `inquiries_contact_name_length_check` CHECK(length(`contact_name`) between 2 and 80),
  CONSTRAINT `inquiries_contact_email_check` CHECK(`contact_email` = lower(trim(`contact_email`)) and length(`contact_email`) between 3 and 320),
  CONSTRAINT `inquiries_company_length_check` CHECK(`company` is null or length(`company`) between 1 and 120),
  CONSTRAINT `inquiries_project_type_check` CHECK(`project_type` in ('website','web-application','ecommerce','brand-refresh','other')),
  CONSTRAINT `inquiries_project_summary_length_check` CHECK(length(`project_summary`) between 20 and 4000),
  CONSTRAINT `inquiries_requirements_json_check` CHECK(json_valid(`requirements_json`) and json_type(`requirements_json`) = 'array' and length(`requirements_json`) <= 512),
  CONSTRAINT `inquiries_integrations_json_check` CHECK(json_valid(`integrations_json`) and json_type(`integrations_json`) = 'array' and length(`integrations_json`) <= 512),
  CONSTRAINT `inquiries_design_readiness_check` CHECK(`design_readiness` in ('ready','partial','need-design')),
  CONSTRAINT `inquiries_requires_authentication_check` CHECK(`requires_authentication` in (0,1)),
  CONSTRAINT `inquiries_requires_payments_check` CHECK(`requires_payments` in (0,1)),
  CONSTRAINT `inquiries_budget_range_check` CHECK(`budget_range` in ('under-2k','2k-5k','5k-10k','10k-plus','unsure')),
  CONSTRAINT `inquiries_timeline_check` CHECK(`timeline` in ('flexible','one-to-two-months','two-to-four-weeks','under-two-weeks')),
  CONSTRAINT `inquiries_existing_url_length_check` CHECK(`existing_url` is null or length(`existing_url`) <= 2048),
  CONSTRAINT `inquiries_reference_urls_json_check` CHECK(json_valid(`reference_urls_json`) and json_type(`reference_urls_json`) = 'array' and length(`reference_urls_json`) <= 12288),
  CONSTRAINT `inquiries_score_points_check` CHECK(`score_points` between 0 and 10),
  CONSTRAINT `inquiries_score_complexity_check` CHECK(`score_complexity` in ('LOW','MEDIUM','HIGH')),
  CONSTRAINT `inquiries_score_engagement_check` CHECK(`score_engagement` in ('2-3 weeks','4-6 weeks','discovery required')),
  CONSTRAINT `inquiries_score_reasons_json_check` CHECK(json_valid(`score_reasons_json`) and json_type(`score_reasons_json`) = 'array' and length(`score_reasons_json`) <= 4096),
  CONSTRAINT `inquiries_status_check` CHECK(`status` in ('INQUIRY','QUALIFIED','DISCOVERY','PROPOSAL_SENT','CLIENT_CREATED','DECLINED','DISQUALIFIED','LOST'))
);--> statement-breakpoint
INSERT INTO `__new_inquiries` SELECT * FROM `inquiries`;--> statement-breakpoint
DROP TABLE `inquiries`;--> statement-breakpoint
ALTER TABLE `__new_inquiries` RENAME TO `inquiries`;--> statement-breakpoint
CREATE UNIQUE INDEX `inquiries_id_workspace_unique` ON `inquiries` (`id`,`workspace_id`);--> statement-breakpoint
CREATE INDEX `inquiries_workspace_status_created_at_idx` ON `inquiries` (`workspace_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `inquiries_workspace_email_created_at_idx` ON `inquiries` (`workspace_id`,`contact_email`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `clients_workspace_primary_email_unique` ON `clients` (`workspace_id`,`primary_email`);--> statement-breakpoint
CREATE TABLE `proposal_conversions` (
  `proposal_id` text PRIMARY KEY NOT NULL,
  `client_id` text NOT NULL,
  `project_id` text NOT NULL,
  `client_created` integer NOT NULL,
  `created_at` integer NOT NULL,
  FOREIGN KEY (`proposal_id`) REFERENCES `proposals`(`id`) ON DELETE cascade,
  CONSTRAINT `proposal_conversions_client_created_check` CHECK(`client_created` in (0,1))
);--> statement-breakpoint
CREATE UNIQUE INDEX `proposal_conversions_project_unique` ON `proposal_conversions` (`project_id`);--> statement-breakpoint
CREATE TABLE `proposal_acceptance_notifications` (
  `proposal_id` text PRIMARY KEY NOT NULL,
  `recipient_email` text NOT NULL,
  `state` text NOT NULL DEFAULT 'PENDING',
  `attempt_count` integer NOT NULL DEFAULT 0,
  `last_attempt_at` integer,
  `sent_at` integer,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`proposal_id`) REFERENCES `proposals`(`id`) ON DELETE cascade,
  CONSTRAINT `proposal_acceptance_notifications_state_check` CHECK(`state` in ('PENDING','SENDING','SENT','FAILED')),
  CONSTRAINT `proposal_acceptance_notifications_recipient_email_check` CHECK(`recipient_email` = lower(trim(`recipient_email`)))
);
