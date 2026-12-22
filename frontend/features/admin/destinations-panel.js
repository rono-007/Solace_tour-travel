"use client";

import TourCataloguePanel from "./tour-catalogue-panel";

export default function DestinationsPanel({
  staff,
  initialDestinationId = "",
  initialView = "",
  siteUrl = "https://solacetour.in",
}) {
  return (
    <TourCataloguePanel
      staff={staff}
      initialDestinationId={initialDestinationId}
      initialView={initialView}
      siteUrl={siteUrl}
    />
  );
}
