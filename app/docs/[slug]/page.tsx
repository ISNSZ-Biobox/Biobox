import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocPageView } from "@/components/docs/doc-page";
import { DOCS_HOME_SLUG } from "@/content/docs/nav";
import { getAllDocs, getDoc, getDocNeighbours } from "@/lib/docs/load";

// Static export: every docs page must be known at build time, and anything else
// is a 404 rather than an attempt to render on demand.
export const dynamicParams = false;

export function generateStaticParams() {
  // The home page is `/docs/`, not `/docs/introduction/` — excluding it here is
  // what keeps a single canonical URL for that content.
  return getAllDocs()
    .filter((page) => page.slug !== DOCS_HOME_SLUG)
    .map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = getDoc(slug);

  if (!page) return { title: "Page not found" };

  return { title: page.title, description: page.summary };
}

export default async function DocDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  // Belt and braces with `dynamicParams = false`: the home slug is a real page,
  // but not at this route.
  if (slug === DOCS_HOME_SLUG) notFound();

  const page = getDoc(slug);
  if (!page) notFound();

  const { prev, next } = getDocNeighbours(slug);

  return <DocPageView page={page} prev={prev} next={next} />;
}
