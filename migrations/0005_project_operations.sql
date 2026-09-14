PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`client_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`start_date` integer,
	`target_date` integer,
	`preview_url` text,
	`delivery_url` text,
	`completed_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`client_id`,`workspace_id`) REFERENCES `clients`(`id`,`workspace_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "projects_name_length_check" CHECK(length("__new_projects"."name") between 1 and 160),
	CONSTRAINT "projects_status_check" CHECK("__new_projects"."status" in ('DRAFT', 'ACTIVE', 'DELIVERED', 'COMPLETED', 'ARCHIVED')),
	CONSTRAINT "projects_completed_at_check" CHECK(("__new_projects"."status" = 'COMPLETED') = ("__new_projects"."completed_at" is not null))
);
--> statement-breakpoint
INSERT INTO `__new_projects`("id", "workspace_id", "client_id", "name", "description", "status", "start_date", "target_date", "preview_url", "delivery_url", "completed_at", "created_at", "updated_at")
SELECT "id", "workspace_id", "client_id", "name", "description", "status", NULL, NULL, NULL, NULL,
  CASE WHEN "status" = 'COMPLETED' THEN "updated_at" ELSE NULL END,
  "created_at", "updated_at" FROM `projects`;--> statement-breakpoint
DROP TABLE `projects`;--> statement-breakpoint
ALTER TABLE `__new_projects` RENAME TO `projects`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `projects_id_client_unique` ON `projects` (`id`,`client_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `projects_id_workspace_unique` ON `projects` (`id`,`workspace_id`);--> statement-breakpoint
CREATE INDEX `projects_workspace_client_created_at_idx` ON `projects` (`workspace_id`,`client_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `__new_activity_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`inquiry_id` text,
	`project_id` text,
	`actor_user_id` text,
	`actor_type` text NOT NULL,
	`event_type` text NOT NULL,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`inquiry_id`) REFERENCES `inquiries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`project_id`,`workspace_id`) REFERENCES `projects`(`id`,`workspace_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "activity_events_actor_type_check" CHECK("__new_activity_events"."actor_type" in ('PUBLIC', 'AUTHENTICATED', 'SYSTEM')),
	CONSTRAINT "activity_events_actor_user_check" CHECK(("__new_activity_events"."actor_type" = 'AUTHENTICATED' and "__new_activity_events"."actor_user_id" is not null) or ("__new_activity_events"."actor_type" in ('PUBLIC', 'SYSTEM') and "__new_activity_events"."actor_user_id" is null)),
	CONSTRAINT "activity_events_event_type_check" CHECK("__new_activity_events"."event_type" in ('INQUIRY_CREATED', 'LEAD_QUALIFIED', 'LEAD_DISCOVERY_STARTED', 'LEAD_DISQUALIFIED', 'LEAD_LOST', 'PROPOSAL_SENT', 'PROPOSAL_CHANGES_REQUESTED', 'PROPOSAL_ACCEPTED', 'CLIENT_CREATED', 'PROJECT_CREATED', 'MILESTONE_STARTED', 'MILESTONE_READY_FOR_REVIEW', 'MILESTONE_CHANGES_REQUESTED', 'MILESTONE_APPROVED', 'FILE_UPLOADED', 'COMMENT_CREATED', 'PROJECT_COMPLETED')),
	CONSTRAINT "activity_events_metadata_json_check" CHECK(json_valid("__new_activity_events"."metadata_json") and json_type("__new_activity_events"."metadata_json") = 'object' and length(cast("__new_activity_events"."metadata_json" as blob)) <= 2048)
);
--> statement-breakpoint
INSERT INTO `__new_activity_events`("id", "workspace_id", "inquiry_id", "project_id", "actor_user_id", "actor_type", "event_type", "metadata_json", "created_at")
SELECT "id", "workspace_id", "inquiry_id", NULL, "actor_user_id", "actor_type", "event_type", "metadata_json", "created_at" FROM `activity_events`;--> statement-breakpoint
DROP TABLE `activity_events`;--> statement-breakpoint
ALTER TABLE `__new_activity_events` RENAME TO `activity_events`;--> statement-breakpoint
CREATE INDEX `activity_events_workspace_created_at_id_idx` ON `activity_events` (`workspace_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `activity_events_inquiry_created_at_id_idx` ON `activity_events` (`inquiry_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `activity_events_project_created_at_id_idx` ON `activity_events` (`project_id`,`created_at`,`id`);
