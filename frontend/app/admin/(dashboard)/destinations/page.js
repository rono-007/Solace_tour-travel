import { getPublicConfig } from "../../../../lib/config.server";
import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import DestinationsPanel from "../../../../features/admin/destinations-panel";

export const dynamic = "force-dynamic";

export default async function AdminDestinationsPage({ searchParams }) {
  const [staff, params, publicConfig] = await Promise.all([
    getAdminStaffSession(),
    searchParams,
    getPublicConfig().catch(() => ({ siteUrl: "https://solacetour.in" })),
  ]);
  const initialDestinationId =
    typeof params?.id === "string"
      ? params.id
      : typeof params?.destination === "string"
        ? params.destination
        : "";
  const initialView =
    params?.tab === "categories" || params?.view === "categories"
      ? "categories"
      : "";
  return (
    <DestinationsPanel
      staff={staff}
      initialDestinationId={initialDestinationId}
      initialView={initialView}
      siteUrl={publicConfig?.siteUrl || "https://solacetour.in"}
    />
  );
}
