import Cards from "../../../features/tours/cards";
import { guides } from "../../../features/guides/guides";
import { pageMetadata } from "../../../lib/metadata";
import { getPublicConfig } from "../../../lib/config.server";
import { buildCollectionJsonLd, JsonLdScript } from "../../../features/cms/json-ld";

export const metadata = pageMetadata(
  "Travel guides for Sikkim and Bali",
  "Find seasonal advice for Sikkim and a five-day route through Bali, with links to Solace tour itineraries.",
  "/travel-guides",
);

export default async function TravelGuidesPage() {
  const publicConfig = await getPublicConfig().catch(() => ({ siteUrl: "" }));
  const jsonLd = buildCollectionJsonLd({
    title: "Travel guides for Sikkim and Bali",
    description: "Find seasonal advice for Sikkim and a five-day route through Bali, with links to Solace tour itineraries.",
    pathname: "/travel-guides",
    siteUrl: publicConfig.siteUrl || "",
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Travel guides", path: "/travel-guides" },
    ],
  });

  return (
    <main className="catalogue wrap">
      <JsonLdScript data={jsonLd} />
      <h1>Travel guides</h1>
      <p className="lead">Choose when to go, how long to stay and where to spend each night.</p>
      <Cards items={guides} basePath="/travel-guides" />
    </main>
  );
}
