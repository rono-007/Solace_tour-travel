import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import AppearancePanel from "../../../../features/admin/appearance-panel";

export const dynamic = "force-dynamic";

export default async function AdminAppearancePage() {
  const staff = await getAdminStaffSession();
  return <AppearancePanel staff={staff} />;
}
