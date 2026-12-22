"use client";

import TourCataloguePanel, { CatalogueThumbnail } from "./tour-catalogue-panel";
import { useAdminBreadcrumb } from "./admin-context";
import styles from "./admin.module.css";

export function TourPackageThumbnail({ imageId, title, canReadMedia }) {
  return (
    <CatalogueThumbnail
      imageId={imageId}
      title={title}
      canReadMedia={canReadMedia}
      className={styles.tourThumbFallback}
    />
  );
}

export default function ToursPanel({
  staff,
  initialTourId = "",
  initialQuery = "",
  initialDestinationId = "",
  siteUrl = "https://solacetour.in",
}) {
  useAdminBreadcrumb("Tour catalogue");
  return (
    <TourCataloguePanel
      staff={staff}
      initialTourId={initialTourId}
      initialQuery={initialQuery}
      initialDestinationId={initialDestinationId}
      siteUrl={siteUrl}
    />
  );
}
