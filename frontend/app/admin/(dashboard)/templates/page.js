import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import TemplatesPanel from "../../../../features/admin/templates-panel";

export const dynamic = "force-dynamic";

export default async function AdminTemplatesPage({ searchParams }) {
  const [staff, params] = await Promise.all([
    getAdminStaffSession(),
    searchParams,
  ]);
  const initialTemplateId = typeof params?.id === "string" ? params.id : "";
  return <TemplatesPanel staff={staff} initialTemplateId={initialTemplateId} />;
}
