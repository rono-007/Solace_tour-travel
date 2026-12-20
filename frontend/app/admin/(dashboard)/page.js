import { getAdminStaffSession } from "../../../features/admin/auth.server";
import OverviewPanel from "../../../features/admin/overview-panel";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const staff = await getAdminStaffSession();
  return <OverviewPanel staff={staff} />;
}
