import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  getEntriesBySlugs,
  getEntry,
  getMolecules,
  getWorksheetsByIds,
} from "@/lib/content/load";
import { EntryDetail } from "@/components/library/entry-detail";
import { RecentlyViewedTracker } from "@/components/library/recently-viewed-tracker";

// Static export: every molecule page must be known at build time, and anything
// else is a 404 rather than an attempt to render on demand.
export const dynamicParams = false;

export function generateStaticParams() {
  return getMolecules().map((entry) => ({ slug: entry.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const entry = getEntry(slug);

  if (!entry || entry.type !== "molecule") {
    return { title: "Molecule not found" };
  }

  return { title: entry.title, description: entry.summary };
}

export default async function MoleculeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const entry = getEntry(slug);

  if (!entry || entry.type !== "molecule") notFound();

  return (
    <>
      <RecentlyViewedTracker slug={entry.slug} />
      <EntryDetail
        entry={entry}
        related={getEntriesBySlugs(entry.related)}
        worksheets={getWorksheetsByIds(entry.worksheets)}
      />
    </>
  );
}
