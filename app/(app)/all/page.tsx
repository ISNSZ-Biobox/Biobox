import type { Metadata } from "next";
import { Suspense } from "react";
import { getAllEntries, getWorksheets } from "@/lib/content/load";
import { toLibraryEntries } from "@/components/library/entry-card";
import { EntryGridSkeleton } from "@/components/library/entry-grid";
import { LibraryView } from "@/components/library/library-view";

export const metadata: Metadata = {
  title: "All entries",
  description:
    "Browse every concept, molecule and case study — search, filter by unit, category or function, or shuffle for an exam sweep.",
};

export default function AllEntriesPage() {
  // The whole library is the related-entries index, so a molecule can link to a concept.
  const entries = getAllEntries();

  return (
    <div className="pb-6">
      <header className="pb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">All entries</h1>
        <p className="measure mt-1 text-sm text-muted-foreground">
          Every molecule, concept and case study in one list. Search titles, aliases and
          summaries, or narrow the list by type.
        </p>
      </header>

      {/* Suspense is required: the view reads `useSearchParams()` and this export is static. */}
      <Suspense fallback={<EntryGridSkeleton />}>
        <LibraryView
          scope="all"
          entries={toLibraryEntries(entries)}
          worksheets={getWorksheets()}
        />
      </Suspense>
    </div>
  );
}
