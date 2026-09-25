-- Threaded replies (one level; enforced in the API), author edits and soft deletes for comments.
ALTER TABLE `comments` ADD COLUMN `parent_id` text REFERENCES `comments`(`id`) ON DELETE cascade;
--> statement-breakpoint
ALTER TABLE `comments` ADD COLUMN `edited_at` integer;
--> statement-breakpoint
ALTER TABLE `comments` ADD COLUMN `deleted_at` integer;
--> statement-breakpoint
CREATE INDEX `comments_parent_idx` ON `comments` (`parent_id`);
