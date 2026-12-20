import { redirect } from "next/navigation";
import AdminShell from "../../../features/admin/admin-shell";
import { getAdminStaffSession } from "../../../features/admin/auth.server";

export const dynamic = "force-dynamic";

export default async function AdminDashboardLayout({ children }) {
  const staff = await getAdminStaffSession();
  if (!staff) {
    redirect("/admin/login");
  }

  return <AdminShell staff={staff}>{children}</AdminShell>;
}
