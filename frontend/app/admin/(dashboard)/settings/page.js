import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import SettingsPanel from "../../../../features/admin/settings-panel";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const staff = await getAdminStaffSession();
  return <SettingsPanel staff={staff} />;
}
