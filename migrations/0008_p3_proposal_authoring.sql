CREATE UNIQUE INDEX `inquiries_id_workspace_unique` ON `inquiries` (`id`,`workspace_id`);--> statement-breakpoint
CREATE TABLE `proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`inquiry_id` text NOT NULL,
	`revision_of_id` text,
	`revision_number` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`title` text NOT NULL,
	`scope` text NOT NULL,
	`deliverables_json` text NOT NULL,
	`assumptions_json` text NOT NULL,
	`timeline` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`revision_terms` text NOT NULL,
	`support_terms` text NOT NULL,
	`valid_until` integer NOT NULL,
	`public_token_hash` text,
	`sent_at` integer,
	`accepted_at` integer,
	`revoked_at` integer,
	`converted_project_id` text,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`inquiry_id`,`workspace_id`) REFERENCES `inquiries`(`id`,`workspace_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`revision_of_id`,`workspace_id`) REFERENCES `proposals`(`id`,`workspace_id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`converted_project_id`,`workspace_id`) REFERENCES `projects`(`id`,`workspace_id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `proposals_revision_number_check` CHECK(`revision_number` >= 1),
	CONSTRAINT `proposals_title_length_check` CHECK(length(`title`) between 1 and 160),
	CONSTRAINT `proposals_scope_length_check` CHECK(length(`scope`) between 1 and 12000),
	CONSTRAINT `proposals_deliverables_json_check` CHECK(json_valid(`deliverables_json`) and json_type(`deliverables_json`) = 'array' and length(cast(`deliverables_json` as blob)) <= 32768),
	CONSTRAINT `proposals_assumptions_json_check` CHECK(json_valid(`assumptions_json`) and json_type(`assumptions_json`) = 'array' and length(cast(`assumptions_json` as blob)) <= 32768),
	CONSTRAINT `proposals_timeline_length_check` CHECK(length(`timeline`) between 1 and 1000),
	CONSTRAINT `proposals_amount_minor_check` CHECK(`amount_minor` > 0),
	CONSTRAINT `proposals_currency_check` CHECK(`currency` glob '[A-Z][A-Z][A-Z]'),
	CONSTRAINT `proposals_revision_terms_length_check` CHECK(length(`revision_terms`) between 1 and 4000),
	CONSTRAINT `proposals_support_terms_length_check` CHECK(length(`support_terms`) between 1 and 4000),
	CONSTRAINT `proposals_valid_until_check` CHECK(`valid_until` > 0),
	CONSTRAINT `proposals_status_check` CHECK(`status` in ('DRAFT', 'SENT', 'CHANGES_REQUESTED', 'DECLINED', 'EXPIRED', 'REVOKED', 'ACCEPTED', 'CONVERTED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `proposals_id_workspace_unique` ON `proposals` (`id`,`workspace_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `proposals_workspace_inquiry_revision_unique` ON `proposals` (`workspace_id`,`inquiry_id`,`revision_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `proposals_public_token_hash_unique` ON `proposals` (`public_token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `proposals_converted_project_unique` ON `proposals` (`converted_project_id`);--> statement-breakpoint
CREATE INDEX `proposals_workspace_status_created_at_idx` ON `proposals` (`workspace_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `proposals_workspace_inquiry_created_at_idx` ON `proposals` (`workspace_id`,`inquiry_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `proposal_milestones` (
	`id` text PRIMARY KEY NOT NULL,
	`proposal_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`position` integer NOT NULL,
	`due_date` integer,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	FOREIGN KEY (`proposal_id`) REFERENCES `proposals`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `proposal_milestones_title_length_check` CHECK(length(`title`) between 1 and 160),
	CONSTRAINT `proposal_milestones_position_check` CHECK(`position` >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `proposal_milestones_id_proposal_unique` ON `proposal_milestones` (`id`,`proposal_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `proposal_milestones_proposal_position_unique` ON `proposal_milestones` (`proposal_id`,`position`);--> statement-breakpoint
CREATE INDEX `proposal_milestones_proposal_position_idx` ON `proposal_milestones` (`proposal_id`,`position`);
