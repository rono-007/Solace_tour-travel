import { getPublicConfig } from "../../../../lib/config.server";
import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import PagesPanel from "../../../../features/admin/pages-panel";

export const dynamic = "force-dynamic";

export default async function AdminPagesPage({ searchParams }) {
  const [staff, params, publicConfig] = await Promise.all([
    getAdminStaffSession(),
    searchParams,
    getPublicConfig().catch(() => ({ siteUrl: "https://solacetour.in" })),
  ]);
  const initialPageId = typeof params?.id === "string" ? params.id : "";
  return (
    <PagesPanel
      staff={staff}
      initialPageId={initialPageId}
      siteUrl={publicConfig?.siteUrl || "https://solacetour.in"}
    />
  );
}
