# Role-Based Access Control (RBAC) & Authorization Matrix

Solace enforces default-deny authorization via `authenticateStaff` + `requirePermission(...)` in [auth.ts](../../src/middleware/auth.ts) and centralized ownership/privilege rules in [policy.ts](../../src/modules/auth/policy.ts).

## 1. Roles Overview

Canonical roles introduced in `migrations/0002_rbac_roles_and_guards.sql`:

1. **`super_admin`** — Business owner with unrestricted access, including Super Admin lifecycle (`users:manage_admins`) and security controls (`security:write`).
2. **`admin`** — Operations manager across catalogue, enquiries, media, audit visibility, settings, and non-Super-Admin staff accounts. Cannot assign, modify, deactivate, or delete `super_admin` users.
3. **`content_editor`** (alias: legacy `editor`) — Manages tours, destinations, promotions, and media uploads/replacements. Zero access to customer enquiries, user accounts, site settings, media deletion, or audit logs.
4. **`enquiry_manager`** (alias: legacy `enquiry_agent`) — Manages enquiries **assigned to their own user ID** (`assigned_to = staff.id`), internal notes, and status transitions. Cannot view unassigned or another agent's enquiries (`403`), cannot export enquiries, and cannot manually retry outbox jobs.
5. **`viewer`** — Read-only access to destinations/categories metadata and approved dashboard/security analytics.

> [!IMPORTANT]
> Backward compatibility during migration preserves existing `editor` and `enquiry_agent` user records with strict least-privilege mappings (`editor` -> `content_editor`, `enquiry_agent` -> `enquiry_manager`). No existing user privileges are silently elevated.

## 2. Permission Matrix

| Permission Code | `super_admin` | `admin` | `content_editor` / `editor` | `enquiry_manager` / `enquiry_agent` | `viewer` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `tours:read` | Yes | Yes | Yes | Yes (catalogue lookup) | — |
| `tours:write` | Yes | Yes | Yes | — | — |
| `tours:publish` | Yes | Yes | Yes | — | — |
| `tours:restore` | Yes | Yes | Yes | — | — |
| `destinations:read` | Yes | Yes | Yes | Yes | Yes |
| `destinations:write` | Yes | Yes | Yes | — | — |
| `media:read` | Yes | Yes | Yes | — | — |
| `media:write` | Yes | Yes | Yes | — | — |
| `media:delete` | Yes | Yes | — | — | — |
| `promotions:read` | Yes | Yes | Yes | — | — |
| `promotions:write` | Yes | Yes | Yes | — | — |
| `enquiries:read` | Yes | Yes | — | Scoped (`assignedTo`) | — |
| `enquiries:read_all` | Yes | Yes | — | — | — |
| `enquiries:write` | Yes | Yes | — | Scoped (`assignedTo`) | — |
| `enquiries:assign` | Yes | Yes | — | — | — |
| `enquiries:retry` | Yes | Yes | — | — | — |
| `enquiries:export` | Yes | Yes | — | — *(scoped to `assignedTo` unless `enquiries:read_all` is also granted)* | — |
| `users:read` | Yes | Yes | — | — | — |
| `users:write` | Yes | Non-SuperAdmin only | — | — | — |
| `users:manage_admins` | Yes | — | — | — | — |
| `roles:read` | Yes | Yes | — | — | — |
| `analytics:read` | Yes | Yes | Yes | Yes | Yes |
| `audit:read` | Yes | Yes | — | — | — |
| `settings:read` | Yes | Yes | — | — | — |
| `settings:write` | Yes | Yes | — | — | — |
| `security:write` | Yes | — | — | — | — |
| `cms:read` | Yes | Yes | Yes | — | Yes |
| `cms:write` | Yes | Yes | Yes | — | — |
| `cms:publish` | Yes | Yes | — | — | — |
| `cms:appearance` | Yes | Yes | — | — | — |
| `cms:redirects` | Yes | Yes | — | — | — |

## 3. Structural Guards

- **Self-Modification Prevention (`assertNotSelfPrivilegedMutation`):** No staff user (including `super_admin`) can delete themselves, deactivate themselves, or alter their own `roleSlug`.
- **Last Active Super Admin Lock (`atomicUpdateUser`, `atomicSoftDeleteUser`):** Single SQL `UPDATE ... WHERE ... (SELECT COUNT(*) ... WHERE slug = 'super_admin' AND is_active = 1 AND deleted_at IS NULL AND id != ?) >= 1` guarantees at least one active Super Admin remains even under concurrent requests.
- **Session Revocation (`revoke-sessions`):** Admins cannot revoke sessions of a `super_admin` (`assertCanManageTargetUser`).
