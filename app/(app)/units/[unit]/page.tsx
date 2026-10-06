import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getAllEntries, getEntriesByUnit, getUnits, getWorksheets } from "@/lib/content/load";
import { toLibraryEntries } from "@/components/library/entry-card";
import { EntryGridSkeleton } from "@/components/library/entry-grid";
import { LibraryView } from "@/components/library/library-view";

export const dynamicParams = false;

export function generateStaticParams() {
  return getUnits().map((unit) => ({ unit: unit.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ unit: string }>;
}): Promise<Metadata> {
  const { unit } = await params;
  const found = getUnits().find((u) => u.id === unit);
  return found
    ? { title: found.label, description: `Every concept, molecule and case study in ${found.label}.` }
    : { title: "Unit not found" };
}

export default async function UnitPage({ params }: { params: Promise<{ unit: string }> }) {
  const { unit } = await params;
  const found = getUnits().find((u) => u.id === unit);
  if (!found) notFound();

  const entries = getEntriesByUnit(found.id);

  return (
    <div className="pb-6">
      <Link
        href="/units/"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        All units
      </Link>

      <header className="flex flex-col gap-3 pt-3 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{found.label}</h1>
          <p className="measure mt-1 text-sm text-muted-foreground">
            Everything in this unit. Work through it card by card, or test yourself with flashcards.
          </p>
        </div>
        {entries.length > 0 ? (
          <Button asChild>
            <Link href={`/flashcards/?unit=${found.id}`}>
              <Sparkles className="size-4" aria-hidden />
              Flashcards for this unit
            </Link>
          </Button>
        ) : null}
      </header>

      <Suspense fallback={<EntryGridSkeleton />}>
        <LibraryView
          scope="all"
          entries={toLibraryEntries(entries, getAllEntries())}
          worksheets={getWorksheets()}
        />
      </Suspense>
    </div>
  );
}
