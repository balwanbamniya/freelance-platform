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
  CONSTRAINT `inquiries_status_check` CHECK(`status` in ('INQUIRY','QUALIFIED','DISCOVERY','PROPOSAL_SENT','DECLINED','DISQUALIFIED','LOST'))
);--> statement-breakpoint
INSERT INTO `__new_inquiries` SELECT * FROM `inquiries`;--> statement-breakpoint
DROP TABLE `inquiries`;--> statement-breakpoint
ALTER TABLE `__new_inquiries` RENAME TO `inquiries`;--> statement-breakpoint
CREATE UNIQUE INDEX `inquiries_id_workspace_unique` ON `inquiries` (`id`,`workspace_id`);--> statement-breakpoint
CREATE INDEX `inquiries_workspace_status_created_at_idx` ON `inquiries` (`workspace_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `inquiries_workspace_email_created_at_idx` ON `inquiries` (`workspace_id`,`contact_email`,`created_at`);--> statement-breakpoint
CREATE TABLE `__new_activity_events` (
  `id` text PRIMARY KEY NOT NULL, `workspace_id` text NOT NULL, `inquiry_id` text, `project_id` text,
  `actor_user_id` text, `actor_type` text NOT NULL, `event_type` text NOT NULL,
  `metadata_json` text DEFAULT '{}' NOT NULL, `created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
  FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE cascade,
  FOREIGN KEY (`inquiry_id`) REFERENCES `inquiries`(`id`) ON DELETE cascade,
  FOREIGN KEY (`project_id`,`workspace_id`) REFERENCES `projects`(`id`,`workspace_id`) ON DELETE cascade,
  FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE restrict,
  CONSTRAINT `activity_events_actor_type_check` CHECK(`actor_type` in ('PUBLIC','AUTHENTICATED','SYSTEM')),
  CONSTRAINT `activity_events_actor_user_check` CHECK((`actor_type` = 'AUTHENTICATED' and `actor_user_id` is not null) or (`actor_type` in ('PUBLIC','SYSTEM') and `actor_user_id` is null)),
  CONSTRAINT `activity_events_event_type_check` CHECK(`event_type` in ('INQUIRY_CREATED','LEAD_QUALIFIED','LEAD_DISCOVERY_STARTED','LEAD_DISQUALIFIED','LEAD_LOST','PROPOSAL_SENT','PROPOSAL_CHANGES_REQUESTED','PROPOSAL_DECLINED','PROPOSAL_ACCEPTED','CLIENT_CREATED','PROJECT_CREATED','MILESTONE_STARTED','MILESTONE_READY_FOR_REVIEW','MILESTONE_CHANGES_REQUESTED','MILESTONE_APPROVED','FILE_UPLOADED','COMMENT_CREATED','PROJECT_COMPLETED')),
  CONSTRAINT `activity_events_metadata_json_check` CHECK(json_valid(`metadata_json`) and json_type(`metadata_json`) = 'object' and length(cast(`metadata_json` as blob)) <= 2048)
);--> statement-breakpoint
INSERT INTO `__new_activity_events` SELECT * FROM `activity_events`;--> statement-breakpoint
DROP TABLE `activity_events`;--> statement-breakpoint
ALTER TABLE `__new_activity_events` RENAME TO `activity_events`;--> statement-breakpoint
CREATE INDEX `activity_events_workspace_created_at_id_idx` ON `activity_events` (`workspace_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `activity_events_inquiry_created_at_id_idx` ON `activity_events` (`inquiry_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `activity_events_project_created_at_id_idx` ON `activity_events` (`project_id`,`created_at`,`id`);
