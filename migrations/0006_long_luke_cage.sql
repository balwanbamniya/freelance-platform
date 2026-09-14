CREATE TABLE `comments` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`milestone_id` text,
	`author_user_id` text NOT NULL,
	`kind` text DEFAULT 'GENERAL' NOT NULL,
	`content` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	FOREIGN KEY (`author_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`milestone_id`,`project_id`) REFERENCES `milestones`(`id`,`project_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "comments_kind_check" CHECK("comments"."kind" in ('GENERAL', 'REVIEW_FEEDBACK', 'CHANGE_REQUEST')),
	CONSTRAINT "comments_content_length_check" CHECK(length("comments"."content") between 1 and 4000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `comments_id_project_unique` ON `comments` (`id`,`project_id`);--> statement-breakpoint
CREATE INDEX `comments_project_created_at_id_idx` ON `comments` (`project_id`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `milestones` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`status` text DEFAULT 'PLANNED' NOT NULL,
	`position` integer NOT NULL,
	`due_date` integer,
	`preview_url` text,
	`ready_for_review_at` integer,
	`approved_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "milestones_title_length_check" CHECK(length("milestones"."title") between 1 and 160),
	CONSTRAINT "milestones_position_check" CHECK("milestones"."position" >= 0),
	CONSTRAINT "milestones_approved_at_check" CHECK(("milestones"."status" = 'APPROVED') = ("milestones"."approved_at" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `milestones_id_project_unique` ON `milestones` (`id`,`project_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `milestones_project_position_unique` ON `milestones` (`project_id`,`position`);--> statement-breakpoint
CREATE INDEX `milestones_project_status_position_idx` ON `milestones` (`project_id`,`status`,`position`);