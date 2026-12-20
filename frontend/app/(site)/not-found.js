import Link from "next/link";
import { getPublicSiteCms } from "../../features/cms/cms.server";

export default async function NotFound() {
  const siteCms = await getPublicSiteCms().catch(() => null);
  const errCopy = siteCms?.copy?.content?.errors || {};

  return (
    <main className="error-page wrap">
      <p className="eyebrow">
        <em />
        Unavailable
      </p>
      <h1>{errCopy.notFoundTitle || "Package unavailable"}</h1>
      <p>
        {errCopy.notFoundBody ||
          "This page may have moved or the itinerary may no longer be available."}
      </p>
      <Link className="btn" href="/">
        {errCopy.notFoundCta || "Explore destinations"}
      </Link>
    </main>
  );
}
