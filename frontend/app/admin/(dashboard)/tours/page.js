import { getPublicConfig } from "../../../../lib/config.server";
import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import ToursPanel from "../../../../features/admin/tours-panel";

export const dynamic = "force-dynamic";

export default async function AdminToursPage({ searchParams }) {
  const [staff, params, publicConfig] = await Promise.all([
    getAdminStaffSession(),
    searchParams,
    getPublicConfig().catch(() => ({ siteUrl: "https://solacetour.in" })),
  ]);
  const initialTourId = typeof params?.id === "string" ? params.id : "";
  const initialQuery = typeof params?.q === "string" ? params.q : "";
  const initialDestinationId =
    typeof params?.destination === "string" ? params.destination : "";
  return (
    <ToursPanel
      staff={staff}
      initialTourId={initialTourId}
      initialQuery={initialQuery}
      initialDestinationId={initialDestinationId}
      siteUrl={publicConfig?.siteUrl || "https://solacetour.in"}
    />
  );
}
