CREATE TABLE `auth_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsecond') * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "auth_sessions_token_hash_length_check" CHECK(length("auth_sessions"."token_hash") = 64),
	CONSTRAINT "auth_sessions_expiry_check" CHECK("auth_sessions"."expires_at" > "auth_sessions"."created_at"),
	CONSTRAINT "auth_sessions_revocation_check" CHECK("auth_sessions"."revoked_at" is null or "auth_sessions"."revoked_at" >= "auth_sessions"."created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_sessions_token_hash_unique` ON `auth_sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `auth_sessions_user_expires_at_idx` ON `auth_sessions` (`user_id`,`expires_at`);--> statement-breakpoint
CREATE TABLE `magic_link_tokens` (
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
	CONSTRAINT "magic_link_tokens_token_hash_length_check" CHECK(length("magic_link_tokens"."token_hash") = 64),
	CONSTRAINT "magic_link_tokens_purpose_check" CHECK("magic_link_tokens"."purpose" = 'OWNER_LOGIN'),
	CONSTRAINT "magic_link_tokens_expiry_check" CHECK("magic_link_tokens"."expires_at" > "magic_link_tokens"."created_at"),
	CONSTRAINT "magic_link_tokens_consumption_check" CHECK(("magic_link_tokens"."consumed_at" is null and "magic_link_tokens"."consumed_session_id" is null) or ("magic_link_tokens"."consumed_at" is not null and "magic_link_tokens"."consumed_session_id" is not null)),
	CONSTRAINT "magic_link_tokens_revocation_check" CHECK("magic_link_tokens"."revoked_at" is null or "magic_link_tokens"."revoked_at" >= "magic_link_tokens"."created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `magic_link_tokens_token_hash_unique` ON `magic_link_tokens` (`token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `magic_link_tokens_consumed_session_id_unique` ON `magic_link_tokens` (`consumed_session_id`);--> statement-breakpoint
CREATE INDEX `magic_link_tokens_user_purpose_created_at_idx` ON `magic_link_tokens` (`user_id`,`purpose`,`created_at`);
