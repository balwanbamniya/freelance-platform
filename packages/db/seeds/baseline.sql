-- Synthetic, deterministic local development data. Never replace these values with customer data.
INSERT INTO `users` (`id`, `email`, `name`, `avatar_url`, `created_at`, `updated_at`)
VALUES
  ('00000000-0000-4000-8000-000000000001', 'owner@clientflow.test', 'Synthetic Owner', NULL, 1767225600000, 1767225600000),
  ('00000000-0000-4000-8000-000000000002', 'freelancer@clientflow.test', 'Synthetic Freelancer', NULL, 1767225600000, 1767225600000)
ON CONFLICT (`id`) DO UPDATE SET
  `email` = excluded.`email`,
  `name` = excluded.`name`,
  `avatar_url` = excluded.`avatar_url`,
  `created_at` = excluded.`created_at`,
  `updated_at` = excluded.`updated_at`;

INSERT INTO `workspaces` (`id`, `owner_user_id`, `name`, `slug`, `created_at`, `updated_at`)
VALUES (
  '00000000-0000-4000-8000-000000000101',
  '00000000-0000-4000-8000-000000000001',
  'ClientFlow Development',
  'clientflow-development',
  1767225600000,
  1767225600000
)
ON CONFLICT (`id`) DO UPDATE SET
  `owner_user_id` = excluded.`owner_user_id`,
  `name` = excluded.`name`,
  `slug` = excluded.`slug`,
  `created_at` = excluded.`created_at`,
  `updated_at` = excluded.`updated_at`;

INSERT INTO `workspace_members` (`workspace_id`, `user_id`, `role`, `created_at`, `updated_at`)
VALUES
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001', 'OWNER', 1767225600000, 1767225600000),
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000002', 'FREELANCER', 1767225600000, 1767225600000)
ON CONFLICT (`workspace_id`, `user_id`) DO UPDATE SET
  `role` = excluded.`role`,
  `created_at` = excluded.`created_at`,
  `updated_at` = excluded.`updated_at`;
