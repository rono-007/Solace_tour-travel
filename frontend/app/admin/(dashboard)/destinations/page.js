import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import DestinationsPanel from "../../../../features/admin/destinations-panel";

export const dynamic = "force-dynamic";

export default async function AdminDestinationsPage() {
  const staff = await getAdminStaffSession();
  return <DestinationsPanel staff={staff} />;
}
