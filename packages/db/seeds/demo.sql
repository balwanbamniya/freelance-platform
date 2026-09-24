-- Dedicated public-demo data only. All identities use example.test and this file
-- must be executed only with the API's `demo` environment.
PRAGMA defer_foreign_keys = ON;

DELETE FROM notification_deliveries WHERE workspace_id = '50000000-0000-4000-8000-000000000101';
DELETE FROM activity_events WHERE workspace_id = '50000000-0000-4000-8000-000000000101';
DELETE FROM files WHERE workspace_id = '50000000-0000-4000-8000-000000000101';
DELETE FROM proposal_acceptance_notifications WHERE proposal_id = '50000000-0000-4000-8000-000000000401';
DELETE FROM proposal_conversions WHERE proposal_id = '50000000-0000-4000-8000-000000000401';
DELETE FROM proposal_milestones WHERE proposal_id = '50000000-0000-4000-8000-000000000401';
DELETE FROM proposals WHERE workspace_id = '50000000-0000-4000-8000-000000000101';
DELETE FROM project_members WHERE project_id = '50000000-0000-4000-8000-000000000301';
DELETE FROM client_users WHERE client_id = '50000000-0000-4000-8000-000000000201';
DELETE FROM milestones WHERE project_id = '50000000-0000-4000-8000-000000000301';
DELETE FROM projects WHERE workspace_id = '50000000-0000-4000-8000-000000000101';
DELETE FROM clients WHERE workspace_id = '50000000-0000-4000-8000-000000000101';
DELETE FROM inquiries WHERE workspace_id = '50000000-0000-4000-8000-000000000101';
DELETE FROM workspace_members WHERE workspace_id = '50000000-0000-4000-8000-000000000101';
DELETE FROM workspaces WHERE id = '50000000-0000-4000-8000-000000000101';
DELETE FROM users WHERE id IN (
  '50000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000002',
  '50000000-0000-4000-8000-000000000003'
);

INSERT INTO users (id, email, name, avatar_url, created_at, updated_at) VALUES
  ('50000000-0000-4000-8000-000000000001', 'avery.owner@example.test', 'Avery Morgan', NULL, 1767225600000, 1767225600000),
  ('50000000-0000-4000-8000-000000000002', 'river.client@example.test', 'River Chen', NULL, 1767312000000, 1767312000000),
  ('50000000-0000-4000-8000-000000000003', 'jules.freelancer@example.test', 'Jules Taylor', NULL, 1767398400000, 1767398400000);

INSERT INTO workspaces (id, owner_user_id, name, slug, created_at, updated_at) VALUES
  ('50000000-0000-4000-8000-000000000101', '50000000-0000-4000-8000-000000000001', 'Northstar Studio (Synthetic)', 'northstar-synthetic', 1767225600000, 1767225600000);

INSERT INTO workspace_members (workspace_id, user_id, role, created_at, updated_at) VALUES
  ('50000000-0000-4000-8000-000000000101', '50000000-0000-4000-8000-000000000001', 'OWNER', 1767225600000, 1767225600000),
  ('50000000-0000-4000-8000-000000000101', '50000000-0000-4000-8000-000000000003', 'FREELANCER', 1767398400000, 1767398400000);

INSERT INTO inquiries (
  id, workspace_id, contact_name, contact_email, company, project_type, project_summary,
  requirements_json, integrations_json, design_readiness, requires_authentication, requires_payments,
  budget_range, timeline, existing_url, reference_urls_json, score_points, score_complexity,
  score_engagement, score_reasons_json, status, created_at, updated_at
) VALUES (
  '50000000-0000-4000-8000-000000000501', '50000000-0000-4000-8000-000000000101',
  'River Chen', 'river.client@example.test', 'Harbor & Pine', 'web-application',
  'A synthetic client portal engagement used only to explain ClientFlow workflows.',
  '["Client portal","Milestone review"]', '["Synthetic CRM"]', 'partial', 1, 0,
  '5k-10k', 'one-to-two-months', NULL, '[]', 7, 'MEDIUM', '4-6 weeks',
  '["Clear project scope","Existing design direction"]', 'CLIENT_CREATED', 1767484800000, 1768089600000
);

INSERT INTO clients (id, workspace_id, name, primary_email, company, status, created_at, updated_at) VALUES
  ('50000000-0000-4000-8000-000000000201', '50000000-0000-4000-8000-000000000101', 'River Chen', 'river.client@example.test', 'Harbor & Pine', 'ACTIVE', 1768089600000, 1768089600000);

INSERT INTO projects (
  id, workspace_id, client_id, name, description, status, start_date, target_date, preview_url,
  delivery_url, completed_at, last_transition_id, created_at, updated_at
) VALUES (
  '50000000-0000-4000-8000-000000000301', '50000000-0000-4000-8000-000000000101',
  '50000000-0000-4000-8000-000000000201', 'Harbor client portal (Synthetic)',
  'A representative read-only project showing the review and delivery lifecycle.', 'ACTIVE',
  1768176000000, 1770595200000, NULL, NULL, NULL, 'demo-project-created', 1768089600000, 1769472000000
);

INSERT INTO client_users (client_id, user_id, role, revoked_at, created_at, updated_at) VALUES
  ('50000000-0000-4000-8000-000000000201', '50000000-0000-4000-8000-000000000002', 'CLIENT', NULL, 1768089600000, 1768089600000);

INSERT INTO project_members (project_id, client_id, user_id, role, revoked_at, created_at, updated_at) VALUES
  ('50000000-0000-4000-8000-000000000301', '50000000-0000-4000-8000-000000000201', '50000000-0000-4000-8000-000000000002', 'CLIENT', NULL, 1768089600000, 1768089600000);

INSERT INTO milestones (
  id, project_id, title, description, status, position, due_date, preview_url, ready_for_review_at,
  approved_at, last_transition_id, created_at, updated_at
) VALUES
  ('50000000-0000-4000-8000-000000000601', '50000000-0000-4000-8000-000000000301', 'Discovery and structure', 'Synthetic approved planning milestone.', 'APPROVED', 0, 1768867200000, NULL, 1768694400000, 1768780800000, 'demo-milestone-approved', 1768176000000, 1768780800000),
  ('50000000-0000-4000-8000-000000000602', '50000000-0000-4000-8000-000000000301', 'Portal review', 'Synthetic milestone ready for client review.', 'READY_FOR_REVIEW', 1, 1770076800000, NULL, 1769904000000, NULL, 'demo-milestone-review', 1768867200000, 1769904000000);

INSERT INTO proposals (
  id, workspace_id, inquiry_id, revision_of_id, revision_number, status, title, scope,
  deliverables_json, assumptions_json, timeline, amount_minor, currency, revision_terms, support_terms,
  valid_until, public_token_hash, sent_at, accepted_at, revoked_at, converted_project_id, created_at, updated_at
) VALUES (
  '50000000-0000-4000-8000-000000000401', '50000000-0000-4000-8000-000000000101',
  '50000000-0000-4000-8000-000000000501', NULL, 1, 'CONVERTED', 'Harbor portal proposal (Synthetic)',
  'A synthetic proposal used to demonstrate atomic conversion without exposing a public capability.',
  '["Client portal","Milestone workflow"]', '["Synthetic fixture only"]', '4-6 weeks', 780000, 'USD',
  'Two revision rounds.', 'Synthetic support handoff.', 1770163200000,
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 1767916800000, 1768089600000,
  NULL, '50000000-0000-4000-8000-000000000301', 1767744000000, 1768089600000
);

INSERT INTO proposal_milestones (id, proposal_id, title, description, position, due_date, created_at, updated_at) VALUES
  ('50000000-0000-4000-8000-000000000701', '50000000-0000-4000-8000-000000000401', 'Discovery and structure', 'Synthetic proposal milestone.', 0, 1768867200000, 1767744000000, 1767744000000),
  ('50000000-0000-4000-8000-000000000702', '50000000-0000-4000-8000-000000000401', 'Portal review', 'Synthetic proposal milestone.', 1, 1770076800000, 1767744000000, 1767744000000);

INSERT INTO proposal_conversions (proposal_id, client_id, project_id, client_created, created_at) VALUES
  ('50000000-0000-4000-8000-000000000401', '50000000-0000-4000-8000-000000000201', '50000000-0000-4000-8000-000000000301', 1, 1768089600000);

INSERT INTO files (
  id, workspace_id, project_id, milestone_id, uploaded_by_user_id, r2_key, original_name,
  content_type, size, availability_state, created_at, updated_at
) VALUES (
  '50000000-0000-4000-8000-000000000801', '50000000-0000-4000-8000-000000000101',
  '50000000-0000-4000-8000-000000000301', '50000000-0000-4000-8000-000000000602',
  '50000000-0000-4000-8000-000000000001',
  'projects/50000000-0000-4000-8000-000000000301/files/50000000-0000-4000-8000-000000000801/object',
  'portal-review-notes.txt', 'text/plain', 195, 'AVAILABLE', 1769904000000, 1769904000000
);

INSERT INTO activity_events (id, workspace_id, inquiry_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at) VALUES
  ('50000000-0000-4000-8000-000000000901', '50000000-0000-4000-8000-000000000101', '50000000-0000-4000-8000-000000000501', NULL, NULL, 'PUBLIC', 'INQUIRY_CREATED', '{}', 1767484800000),
  ('50000000-0000-4000-8000-000000000902', '50000000-0000-4000-8000-000000000101', '50000000-0000-4000-8000-000000000501', NULL, '50000000-0000-4000-8000-000000000001', 'AUTHENTICATED', 'LEAD_QUALIFIED', '{}', 1767571200000),
  ('50000000-0000-4000-8000-000000000903', '50000000-0000-4000-8000-000000000101', '50000000-0000-4000-8000-000000000501', NULL, '50000000-0000-4000-8000-000000000001', 'AUTHENTICATED', 'PROPOSAL_SENT', '{}', 1767916800000),
  ('50000000-0000-4000-8000-000000000904', '50000000-0000-4000-8000-000000000101', '50000000-0000-4000-8000-000000000501', '50000000-0000-4000-8000-000000000301', NULL, 'PUBLIC', 'PROPOSAL_ACCEPTED', '{}', 1768089600000),
  ('50000000-0000-4000-8000-000000000905', '50000000-0000-4000-8000-000000000101', '50000000-0000-4000-8000-000000000501', '50000000-0000-4000-8000-000000000301', NULL, 'SYSTEM', 'CLIENT_CREATED', '{}', 1768089600001),
  ('50000000-0000-4000-8000-000000000906', '50000000-0000-4000-8000-000000000101', '50000000-0000-4000-8000-000000000501', '50000000-0000-4000-8000-000000000301', NULL, 'SYSTEM', 'PROJECT_CREATED', '{}', 1768089600002),
  ('50000000-0000-4000-8000-000000000907', '50000000-0000-4000-8000-000000000101', NULL, '50000000-0000-4000-8000-000000000301', '50000000-0000-4000-8000-000000000001', 'AUTHENTICATED', 'MILESTONE_READY_FOR_REVIEW', '{"milestoneId":"50000000-0000-4000-8000-000000000602"}', 1769904000000),
  ('50000000-0000-4000-8000-000000000908', '50000000-0000-4000-8000-000000000101', NULL, '50000000-0000-4000-8000-000000000301', '50000000-0000-4000-8000-000000000001', 'AUTHENTICATED', 'FILE_UPLOADED', '{"fileId":"50000000-0000-4000-8000-000000000801"}', 1769904000001);
