import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import ToursPanel from "../../../../features/admin/tours-panel";

export const dynamic = "force-dynamic";

export default async function AdminToursPage() {
  const staff = await getAdminStaffSession();
  return <ToursPanel staff={staff} />;
}
