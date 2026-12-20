import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import MediaPanel from "../../../../features/admin/media-panel";

export const dynamic = "force-dynamic";

export default async function AdminMediaPage() {
  const staff = await getAdminStaffSession();
  return <MediaPanel staff={staff} />;
}
