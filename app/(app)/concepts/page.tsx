import type { Metadata } from "next";
import { Suspense } from "react";
import { getAllEntries, getConcepts, getWorksheets } from "@/lib/content/load";
import { toLibraryEntries } from "@/components/library/entry-card";
import { EntryGridSkeleton } from "@/components/library/entry-grid";
import { LibraryView } from "@/components/library/library-view";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = {
  title: "Concepts",
  description:
    "The concept library — the processes and principles behind the molecules, with worked explanations and practice worksheets.",
};

export default function ConceptsPage() {
  const concepts = getConcepts();

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Concepts"
        description="The processes and principles behind the molecules. Each card opens a full explanation with a table of contents."
      />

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
