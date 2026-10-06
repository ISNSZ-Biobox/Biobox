import type { Metadata } from "next";
import { Suspense } from "react";
import { getAllEntries, getWorksheets } from "@/lib/content/load";
import { toLibraryEntries } from "@/components/library/entry-card";
import { EntryGridSkeleton } from "@/components/library/entry-grid";
import { LibraryView } from "@/components/library/library-view";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = {
  title: "All entries",
  description:
    "Browse every concept, molecule and case study — search, filter by unit, category or function, or shuffle for an exam sweep.",
};

export default function AllEntriesPage() {
  // The whole library is the related-entries index, so a molecule can link to a concept.
  const entries = getAllEntries();

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="All entries"
        description="Every molecule, concept and case study in one list. Search titles, aliases and summaries, or narrow the list by type."
      />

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
