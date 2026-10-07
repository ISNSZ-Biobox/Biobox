import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocPageView } from "@/components/docs/doc-page";
import { DOCS_HOME_SLUG } from "@/content/docs/nav";
import { getDoc, getDocNeighbours } from "@/lib/docs/load";

/**
 * `/docs/` — the first page in the reading order.
 *
 * Its slug is `introduction`, but it is served here rather than at
 * `/docs/introduction/`; `app/docs/[slug]/page.tsx` deliberately excludes that
 * slug so there is exactly one URL per page.
 */
export function generateMetadata(): Metadata {
  const page = getDoc(DOCS_HOME_SLUG);
  if (!page) return { title: "Docs" };
  /*
    `title.template` on `app/docs/layout.tsx` does not apply to a page in the *same*
    segment as the layout, so without this the docs home would be the one page
    titled "… · Biobox" instead of "… · Biobox docs". `absolute` opts out of the
    root layout's template as well, which is what makes the suffix land once.
  */
  return {
    title: { absolute: `${page.title} · Biobox docs` },
    description: page.summary,
  };
}

export default function DocsHomePage() {
  const page = getDoc(DOCS_HOME_SLUG);
  if (!page) notFound();

  const { prev, next } = getDocNeighbours(DOCS_HOME_SLUG);

  return <DocPageView page={page} prev={prev} next={next} />;
}
