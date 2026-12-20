import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import UsersPanel from "../../../../features/admin/users-panel";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const staff = await getAdminStaffSession();
  return <UsersPanel staff={staff} />;
}
