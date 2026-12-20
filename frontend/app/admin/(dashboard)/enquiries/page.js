import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import EnquiriesPanel from "../../../../features/admin/enquiries-panel";

export const dynamic = "force-dynamic";

export default async function AdminEnquiriesPage() {
  const staff = await getAdminStaffSession();
  return <EnquiriesPanel staff={staff} />;
}
