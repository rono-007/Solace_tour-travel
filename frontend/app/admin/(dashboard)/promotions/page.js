import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import PromotionsPanel from "../../../../features/admin/promotions-panel";

export const dynamic = "force-dynamic";

export default async function AdminPromotionsPage() {
  const staff = await getAdminStaffSession();
  return <PromotionsPanel staff={staff} />;
}
