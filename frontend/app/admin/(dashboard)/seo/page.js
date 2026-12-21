import { getPublicConfig } from "../../../../lib/config.server";
import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import SeoPanel from "../../../../features/admin/seo-panel";

export const dynamic = "force-dynamic";

export default async function AdminSeoPage() {
  const [staff, publicConfig] = await Promise.all([
    getAdminStaffSession(),
    getPublicConfig().catch(() => ({ siteUrl: "https://solacetour.in" })),
  ]);
  return (
    <SeoPanel
      staff={staff}
      siteUrl={publicConfig?.siteUrl || "https://solacetour.in"}
    />
  );
}
