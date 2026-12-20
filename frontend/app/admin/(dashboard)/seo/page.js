import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import SeoPanel from "../../../../features/admin/seo-panel";

export const dynamic = "force-dynamic";

export default async function AdminSeoPage() {
  const staff = await getAdminStaffSession();
  return <SeoPanel staff={staff} />;
}
