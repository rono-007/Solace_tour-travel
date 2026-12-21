import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import EnquiriesPanel from "../../../../features/admin/enquiries-panel";

export const dynamic = "force-dynamic";

export default async function AdminEnquiriesPage({ searchParams }) {
  const [staff, params] = await Promise.all([
    getAdminStaffSession(),
    searchParams,
  ]);
  const initialEnquiryId = typeof params?.id === "string" ? params.id : "";
  const initialStatus = typeof params?.status === "string" ? params.status : "";
  return (
    <EnquiriesPanel
      staff={staff}
      initialEnquiryId={initialEnquiryId}
      initialStatus={initialStatus}
    />
  );
}
