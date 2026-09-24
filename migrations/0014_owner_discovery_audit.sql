PRAGMA defer_foreign_keys = ON;--> statement-breakpoint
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
  CONSTRAINT `activity_events_event_type_check` CHECK(`event_type` in ('INQUIRY_CREATED','LEAD_QUALIFIED','LEAD_DISCOVERY_STARTED','LEAD_DISQUALIFIED','LEAD_LOST','PROPOSAL_SENT','PROPOSAL_CHANGES_REQUESTED','PROPOSAL_DECLINED','PROPOSAL_ACCEPTED','PROPOSAL_REVOKED','PROPOSAL_REISSUED','CLIENT_CREATED','PROJECT_CREATED','PROJECT_ACTIVATED','PROJECT_DELIVERED','MILESTONE_CREATED','MILESTONE_STARTED','MILESTONE_READY_FOR_REVIEW','MILESTONE_CHANGES_REQUESTED','MILESTONE_APPROVED','FILE_UPLOADED','COMMENT_CREATED','PROJECT_COMPLETED')),
  CONSTRAINT `activity_events_metadata_json_check` CHECK(json_valid(`metadata_json`) and json_type(`metadata_json`) = 'object' and length(cast(`metadata_json` as blob)) <= 2048)
);--> statement-breakpoint
INSERT INTO `__new_activity_events` SELECT * FROM `activity_events`;--> statement-breakpoint
DROP TABLE `activity_events`;--> statement-breakpoint
ALTER TABLE `__new_activity_events` RENAME TO `activity_events`;--> statement-breakpoint
CREATE INDEX `activity_events_workspace_created_at_id_idx` ON `activity_events` (`workspace_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `activity_events_inquiry_created_at_id_idx` ON `activity_events` (`inquiry_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `activity_events_project_created_at_id_idx` ON `activity_events` (`project_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `inquiries_workspace_created_at_id_idx` ON `inquiries` (`workspace_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `proposals_workspace_created_at_id_idx` ON `proposals` (`workspace_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `clients_workspace_created_at_id_idx` ON `clients` (`workspace_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `clients_workspace_status_created_at_id_idx` ON `clients` (`workspace_id`,`status`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `projects_workspace_created_at_id_idx` ON `projects` (`workspace_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `projects_workspace_status_created_at_id_idx` ON `projects` (`workspace_id`,`status`,`created_at`,`id`);
