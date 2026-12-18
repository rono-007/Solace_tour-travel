import type {
  AuthStaff,
  CanonicalRoleSlug,
  StaffRoleSlug,
} from "../../types/env";
import { ForbiddenError } from "../../utils/errors";

export function normalizeRoleSlug(slug: string): CanonicalRoleSlug {
  if (slug === "editor") return "content_editor";
  if (slug === "enquiry_agent") return "enquiry_manager";
  if (
    slug === "super_admin" ||
    slug === "admin" ||
    slug === "content_editor" ||
    slug === "enquiry_manager" ||
    slug === "viewer"
  ) {
    return slug;
  }
  return "viewer";
}

export const ROLE_RANK: Record<CanonicalRoleSlug, number> = {
  super_admin: 500,
  admin: 400,
  content_editor: 200,
  enquiry_manager: 200,
  viewer: 100,
};

export const ASSIGNABLE_ROLE_SLUGS = [
  "super_admin",
  "admin",
  "content_editor",
  "enquiry_manager",
  "viewer",
  "editor",
  "enquiry_agent",
] as const;

export function isSuperAdminRole(slug: string): boolean {
  return normalizeRoleSlug(slug) === "super_admin";
}

export function assertCanManageTargetUser(
  actor: AuthStaff,
  targetRoleSlug: string,
  requestedRoleSlug?: string,
) {
  const actorCanManageSuperAdmins =
    actor.canonicalRole === "super_admin" &&
    actor.permissions.includes("users:manage_admins");

  if (isSuperAdminRole(targetRoleSlug) && !actorCanManageSuperAdmins) {
    throw new ForbiddenError(
      "Only a Super Admin can modify or delete a Super Admin account.",
    );
  }

  if (requestedRoleSlug && isSuperAdminRole(requestedRoleSlug) && !actorCanManageSuperAdmins) {
    throw new ForbiddenError(
      "Only a Super Admin can assign the Super Admin role.",
    );
  }

  // Prevent Admins from creating/promoting/modifying peers with equal admin rank
  // unless they hold explicit users:manage_admins (Super Admin).
  if (
    requestedRoleSlug &&
    normalizeRoleSlug(requestedRoleSlug) === "admin" &&
    !actorCanManageSuperAdmins &&
    actor.canonicalRole !== "admin"
  ) {
    throw new ForbiddenError("Insufficient privileges to assign the Admin role.");
  }
}

export function assertNotSelfPrivilegedMutation(
  actorId: string,
  targetUserId: string,
  patch: { roleSlug?: StaffRoleSlug; isActive?: boolean; deleting?: boolean },
) {
  if (actorId !== targetUserId) return;

  if (patch.deleting) {
    throw new ForbiddenError("You cannot delete your own staff account.");
  }
  if (patch.isActive === false) {
    throw new ForbiddenError("You cannot deactivate your own active account.");
  }
  if (patch.roleSlug !== undefined) {
    throw new ForbiddenError("You cannot modify your own role assignment.");
  }
}

export function canAccessEnquiryRecord(
  staff: AuthStaff,
  enquiry: { assignedTo: string | null },
): boolean {
  if (staff.permissions.includes("enquiries:read_all")) {
    return true;
  }
  return enquiry.assignedTo !== null && enquiry.assignedTo === staff.id;
}

export function assertEnquiryAccess(
  staff: AuthStaff,
  enquiry: { assignedTo: string | null },
) {
  if (!canAccessEnquiryRecord(staff, enquiry)) {
    throw new ForbiddenError(
      "You can only access customer enquiries assigned to you.",
    );
  }
}
