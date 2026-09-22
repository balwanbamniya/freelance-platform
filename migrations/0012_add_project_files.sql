CREATE TABLE `files` (
  `id` text PRIMARY KEY NOT NULL,
  `workspace_id` text NOT NULL,
  `project_id` text NOT NULL,
  `milestone_id` text,
  `uploaded_by_user_id` text NOT NULL,
  `r2_key` text NOT NULL,
  `original_name` text NOT NULL,
  `content_type` text NOT NULL,
  `size` integer NOT NULL,
  `availability_state` text DEFAULT 'PENDING_UPLOAD' NOT NULL,
  `created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
  FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON DELETE cascade,
  FOREIGN KEY (`uploaded_by_user_id`) REFERENCES `users`(`id`) ON DELETE restrict,
  FOREIGN KEY (`project_id`,`workspace_id`) REFERENCES `projects`(`id`,`workspace_id`) ON DELETE cascade,
  FOREIGN KEY (`milestone_id`,`project_id`) REFERENCES `milestones`(`id`,`project_id`) ON DELETE set null,
  CONSTRAINT `files_original_name_length_check` CHECK(length(`original_name`) between 1 and 255),
  CONSTRAINT `files_content_type_length_check` CHECK(length(`content_type`) between 1 and 127),
  CONSTRAINT `files_size_check` CHECK(`size` > 0 and `size` <= 26214400),
  CONSTRAINT `files_r2_key_length_check` CHECK(length(`r2_key`) between 1 and 1024)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `files_r2_key_unique` ON `files` (`r2_key`);
--> statement-breakpoint
CREATE INDEX `files_project_availability_created_at_idx` ON `files` (`project_id`,`availability_state`,`created_at`,`id`);
