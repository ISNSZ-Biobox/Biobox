import type { Metadata } from "next";
import { Suspense } from "react";
import { getAllEntries, getCaseStudies, getWorksheets } from "@/lib/content/load";
import { toLibraryEntries } from "@/components/library/entry-card";
import { EntryGridSkeleton } from "@/components/library/entry-grid";
import { LibraryView } from "@/components/library/library-view";

export const metadata: Metadata = {
  title: "Case studies",
  description:
    "Real-world examples — extinctions, invasive species, pollution and conservation — that put the concepts to work.",
};

export default function CaseStudiesPage() {
  return (
    <div className="pb-6">
      <header className="pb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Case studies</h1>
        <p className="measure mt-1 text-sm text-muted-foreground">
          Real places and species that show the concepts in action. Each one follows the same
          outline: background, cause, effects and outcome.
        </p>
      </header>

      <Suspense fallback={<EntryGridSkeleton />}>
        <LibraryView
          scope="case-studies"
          entries={toLibraryEntries(getCaseStudies(), getAllEntries())}
          worksheets={getWorksheets()}
        />
      </Suspense>
    </div>
  );
}
