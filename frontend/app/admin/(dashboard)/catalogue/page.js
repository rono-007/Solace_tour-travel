import { getPublicConfig } from "../../../../lib/config.server";
import { getAdminStaffSession } from "../../../../features/admin/auth.server";
import TourCataloguePanel from "../../../../features/admin/tour-catalogue-panel";

export const dynamic = "force-dynamic";

export default async function AdminCataloguePage({ searchParams }) {
  const [staff, params, publicConfig] = await Promise.all([
    getAdminStaffSession(),
    searchParams,
    getPublicConfig().catch(() => ({ siteUrl: "https://solacetour.in" })),
  ]);

  const initialDestinationId =
    typeof params?.destination === "string"
      ? params.destination
      : typeof params?.dest === "string"
        ? params.dest
        : "";
  const initialTourId =
    typeof params?.tour === "string"
      ? params.tour
      : typeof params?.id === "string"
        ? params.id
        : "";
  const initialQuery = typeof params?.q === "string" ? params.q : "";
  const initialView = typeof params?.view === "string" ? params.view : "";

  return (
    <TourCataloguePanel
      staff={staff}
      initialDestinationId={initialDestinationId}
      initialTourId={initialTourId}
      initialQuery={initialQuery}
      initialView={initialView}
      siteUrl={publicConfig?.siteUrl || "https://solacetour.in"}
    />
  );
}
