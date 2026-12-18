-- Backward-compatible 5-role RBAC expansion, tour categories, and DB immutability triggers

INSERT OR IGNORE INTO roles (id, slug, name, description) VALUES
  ('11111111-1111-4111-8111-111111111100', 'super_admin', 'Super Administrator', 'Business owner with full security, role, user, and platform control.'),
  ('11111111-1111-4111-8111-111111111101', 'admin', 'Administrator', 'Business operations and catalogue management; cannot modify Super Admin accounts.'),
  ('11111111-1111-4111-8111-111111111102', 'editor', 'Content Editor', 'Legacy alias for content_editor permissions.'),
  ('11111111-1111-4111-8111-111111111103', 'enquiry_agent', 'Enquiry Agent', 'Legacy alias for assignment-scoped enquiry_manager permissions.'),
  ('11111111-1111-4111-8111-111111111104', 'content_editor', 'Content Editor', 'Manage tours, destinations, promotions, and media without PII or user access.'),
  ('11111111-1111-4111-8111-111111111105', 'enquiry_manager', 'Enquiry Manager', 'Manage assigned enquiries, notes, and enquiry statuses.'),
  ('11111111-1111-4111-8111-111111111106', 'viewer', 'Viewer', 'Read-only access to approved summary analytics and published metadata.');--> statement-breakpoint

INSERT OR IGNORE INTO permissions (id, code, description) VALUES
  ('22222222-2222-4222-8222-222222222201', 'tours:read', 'View all tour packages including drafts'),
  ('22222222-2222-4222-8222-222222222202', 'tours:write', 'Create, update, and soft-delete tour packages'),
  ('22222222-2222-4222-8222-222222222203', 'tours:publish', 'Publish and archive tour packages'),
  ('22222222-2222-4222-8222-222222222204', 'destinations:read', 'View destinations and categories'),
  ('22222222-2222-4222-8222-222222222205', 'destinations:write', 'Create, update, and delete destinations and categories'),
  ('22222222-2222-4222-8222-222222222206', 'media:read', 'List and inspect media assets'),
  ('22222222-2222-4222-8222-222222222207', 'media:write', 'Upload and replace media assets'),
  ('22222222-2222-4222-8222-222222222208', 'media:delete', 'Delete unreferenced media assets'),
  ('22222222-2222-4222-8222-222222222209', 'promotions:read', 'View promotional special packages'),
  ('22222222-2222-4222-8222-222222222210', 'promotions:write', 'Create, update, and delete special packages'),
  ('22222222-2222-4222-8222-222222222211', 'enquiries:read', 'View assigned customer enquiries'),
  ('22222222-2222-4222-8222-222222222212', 'enquiries:write', 'Update assigned enquiry status and notes'),
  ('22222222-2222-4222-8222-222222222213', 'users:read', 'View staff users and roles'),
  ('22222222-2222-4222-8222-222222222214', 'users:write', 'Provision and manage non-super-admin staff users'),
  ('22222222-2222-4222-8222-222222222215', 'analytics:read', 'View approved dashboard and analytics summaries'),
  ('22222222-2222-4222-8222-222222222216', 'audit:read', 'View immutable staff activity audit logs'),
  ('22222222-2222-4222-8222-222222222217', 'settings:read', 'View site settings'),
  ('22222222-2222-4222-8222-222222222218', 'settings:write', 'Update site settings'),
  ('22222222-2222-4222-8222-222222222219', 'users:manage_admins', 'Create, edit, or deactivate Super Admin accounts'),
  ('22222222-2222-4222-8222-222222222220', 'roles:read', 'View RBAC roles and permission definitions'),
  ('22222222-2222-4222-8222-222222222221', 'security:write', 'Manage security configuration and revoke staff sessions'),
  ('22222222-2222-4222-8222-222222222222', 'enquiries:read_all', 'View all enquiries regardless of staff assignment'),
  ('22222222-2222-4222-8222-222222222223', 'enquiries:assign', 'Assign enquiries across staff accounts'),
  ('22222222-2222-4222-8222-222222222224', 'enquiries:retry', 'Retry failed email outbox jobs and inspect delivery diagnostics'),
  ('22222222-2222-4222-8222-222222222225', 'enquiries:export', 'Export enquiry records'),
  ('22222222-2222-4222-8222-222222222226', 'tours:restore', 'Restore soft-deleted packages and destinations');--> statement-breakpoint

-- Grant super_admin all permissions
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT '11111111-1111-4111-8111-111111111100', id FROM permissions;--> statement-breakpoint

-- Admin operational grants (excluding users:manage_admins & security:write)
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222220'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222222'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222223'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222224'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222225'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222226'),
  -- Legacy editor + content_editor grants (explicitly exclude enquiries & users)
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222226'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222201'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222202'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222203'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222204'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222205'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222206'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222207'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222209'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222210'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222215'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222226'),
  -- Enquiry manager grants (assignment-scoped; no retry/export/read_all)
  ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222201'),
  ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222204'),
  ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222211'),
  ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222212'),
  ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222215'),
  -- Viewer read-only approved reporting metrics
  ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222215'),
  ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222204');--> statement-breakpoint

-- Remove deprecated "normal" tour category if present and add Family Tours (preserving domestic, international, honeymoon, group)
DELETE FROM special_packages WHERE category_id IN (SELECT id FROM tour_categories WHERE slug = 'normal');--> statement-breakpoint
DELETE FROM package_categories WHERE category_id IN (SELECT id FROM tour_categories WHERE slug = 'normal');--> statement-breakpoint
DELETE FROM tour_categories WHERE slug = 'normal';--> statement-breakpoint

INSERT OR IGNORE INTO tour_categories (id, slug, label, caption, icon, sort_order, status) VALUES
  ('33333333-3333-4333-8333-333333333306', 'family', 'Family Tours', 'Comfortable multi-generation pacing', 'users', 5, 'published');--> statement-breakpoint

INSERT OR IGNORE INTO package_categories (package_id, category_id)
SELECT '66666666-6666-4666-8666-666666666601', '33333333-3333-4333-8333-333333333306'
WHERE EXISTS (SELECT 1 FROM tour_packages WHERE id = '66666666-6666-4666-8666-666666666601');--> statement-breakpoint

-- Immutability triggers on audit_logs and email_outbox_events
CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs records are immutable');
END;--> statement-breakpoint

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs records are immutable');
END;--> statement-breakpoint

CREATE TRIGGER IF NOT EXISTS trg_outbox_events_no_update
BEFORE UPDATE ON email_outbox_events
BEGIN
  SELECT RAISE(ABORT, 'email_outbox_events records are immutable');
END;
