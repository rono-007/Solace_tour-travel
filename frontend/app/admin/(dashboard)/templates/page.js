import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import TemplatesPanel from "../../../../features/admin/templates-panel";

export const dynamic = "force-dynamic";

export default async function AdminTemplatesPage() {
  const staff = await getAdminStaffSession();
  return <TemplatesPanel staff={staff} />;
}
