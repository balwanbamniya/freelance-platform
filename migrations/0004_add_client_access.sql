CREATE TABLE `client_users` (
	`client_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'CLIENT' NOT NULL,
	`revoked_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	PRIMARY KEY(`client_id`, `user_id`),
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "client_users_role_check" CHECK("client_users"."role" = 'CLIENT')
);
--> statement-breakpoint
CREATE INDEX `client_users_user_active_idx` ON `client_users` (`user_id`,`revoked_at`);--> statement-breakpoint
CREATE TABLE `clients` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`primary_email` text NOT NULL,
	`company` text,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "clients_primary_email_normalized_check" CHECK("clients"."primary_email" = lower(trim("clients"."primary_email"))),
	CONSTRAINT "clients_name_length_check" CHECK(length("clients"."name") between 1 and 120),
	CONSTRAINT "clients_status_check" CHECK("clients"."status" in ('ACTIVE', 'ARCHIVED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `clients_id_workspace_unique` ON `clients` (`id`,`workspace_id`);--> statement-breakpoint
CREATE INDEX `clients_workspace_created_at_idx` ON `clients` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `project_members` (
	`project_id` text NOT NULL,
	`client_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'CLIENT' NOT NULL,
	`revoked_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	PRIMARY KEY(`project_id`, `user_id`),
	FOREIGN KEY (`project_id`,`client_id`) REFERENCES `projects`(`id`,`client_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`client_id`,`user_id`) REFERENCES `client_users`(`client_id`,`user_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "project_members_role_check" CHECK("project_members"."role" = 'CLIENT')
);
--> statement-breakpoint
CREATE INDEX `project_members_user_active_idx` ON `project_members` (`user_id`,`revoked_at`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`client_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`client_id`,`workspace_id`) REFERENCES `clients`(`id`,`workspace_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "projects_name_length_check" CHECK(length("projects"."name") between 1 and 160),
	CONSTRAINT "projects_status_check" CHECK("projects"."status" in ('ACTIVE', 'COMPLETED', 'ARCHIVED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `projects_id_client_unique` ON `projects` (`id`,`client_id`);--> statement-breakpoint
CREATE INDEX `projects_workspace_client_created_at_idx` ON `projects` (`workspace_id`,`client_id`,`created_at`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_magic_link_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`purpose` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`consumed_session_id` text,
	`revoked_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "magic_link_tokens_token_hash_length_check" CHECK(length("__new_magic_link_tokens"."token_hash") = 64),
	CONSTRAINT "magic_link_tokens_purpose_check" CHECK("__new_magic_link_tokens"."purpose" in ('OWNER_LOGIN', 'CLIENT_LOGIN')),
	CONSTRAINT "magic_link_tokens_expiry_check" CHECK("__new_magic_link_tokens"."expires_at" > "__new_magic_link_tokens"."created_at"),
	CONSTRAINT "magic_link_tokens_consumption_check" CHECK(("__new_magic_link_tokens"."consumed_at" is null and "__new_magic_link_tokens"."consumed_session_id" is null) or ("__new_magic_link_tokens"."consumed_at" is not null and "__new_magic_link_tokens"."consumed_session_id" is not null)),
	CONSTRAINT "magic_link_tokens_revocation_check" CHECK("__new_magic_link_tokens"."revoked_at" is null or "__new_magic_link_tokens"."revoked_at" >= "__new_magic_link_tokens"."created_at")
);
--> statement-breakpoint
INSERT INTO `__new_magic_link_tokens`("id", "user_id", "token_hash", "purpose", "expires_at", "consumed_at", "consumed_session_id", "revoked_at", "created_at", "updated_at") SELECT "id", "user_id", "token_hash", "purpose", "expires_at", "consumed_at", "consumed_session_id", "revoked_at", "created_at", "updated_at" FROM `magic_link_tokens`;--> statement-breakpoint
DROP TABLE `magic_link_tokens`;--> statement-breakpoint
ALTER TABLE `__new_magic_link_tokens` RENAME TO `magic_link_tokens`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `magic_link_tokens_token_hash_unique` ON `magic_link_tokens` (`token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `magic_link_tokens_consumed_session_id_unique` ON `magic_link_tokens` (`consumed_session_id`);--> statement-breakpoint
CREATE INDEX `magic_link_tokens_user_purpose_created_at_idx` ON `magic_link_tokens` (`user_id`,`purpose`,`created_at`);