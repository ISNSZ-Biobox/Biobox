import type { Metadata } from "next";
import { Suspense } from "react";
import { getAllEntries, getConcepts, getWorksheets } from "@/lib/content/load";
import { toLibraryEntries } from "@/components/library/entry-card";
import { EntryGridSkeleton } from "@/components/library/entry-grid";
import { LibraryView } from "@/components/library/library-view";

export const metadata: Metadata = {
  title: "Concepts",
  description:
    "The concept library — the processes and principles behind the molecules, with worked explanations and practice worksheets.",
};

export default function ConceptsPage() {
  const concepts = getConcepts();

  return (
    <div className="pb-6">
      <header className="pb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Concepts</h1>
        <p className="measure mt-1 text-sm text-muted-foreground">
          The processes and principles behind the molecules. Each card opens a full explanation with
          a table of contents.
        </p>
      </header>

      {/* Suspense is required: the view reads `useSearchParams()` and this export is static. */}
      <Suspense fallback={<EntryGridSkeleton />}>
        <LibraryView
          scope="concepts"
          entries={toLibraryEntries(concepts, getAllEntries())}
          worksheets={getWorksheets()}
        />
      </Suspense>
    </div>
  );
}
