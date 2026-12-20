import GuideArticle from "../../../../features/guides/guide-article";
import { sikkimGuide as guide } from "../../../../features/guides/guides";
import { pageMetadata } from "../../../../lib/metadata";

export const metadata = pageMetadata(guide.title, guide.summary, `/travel-guides/${guide.slug}`);

export default function Page() {
  return <GuideArticle guide={guide} />;
}
