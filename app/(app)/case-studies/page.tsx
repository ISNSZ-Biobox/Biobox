import type { Metadata } from "next";
import { Suspense } from "react";
import { getAllEntries, getCaseStudies, getWorksheets } from "@/lib/content/load";
import { toLibraryEntries } from "@/components/library/entry-card";
import { EntryGridSkeleton } from "@/components/library/entry-grid";
import { LibraryView } from "@/components/library/library-view";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = {
  title: "Case studies",
  description:
    "Real-world examples — extinctions, invasive species, pollution and conservation — that put the concepts to work.",
};

export default function CaseStudiesPage() {
  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Case studies"
        description="Real places and species that show the concepts in action. Each one follows the same outline: background, cause, effects and outcome."
      />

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
