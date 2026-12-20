import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import PagesPanel from "../../../../features/admin/pages-panel";

export const dynamic = "force-dynamic";

export default async function AdminPagesPage() {
  const staff = await getAdminStaffSession();
  return <PagesPanel staff={staff} />;
}
