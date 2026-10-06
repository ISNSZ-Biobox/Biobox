import type { Metadata } from "next";
import { Suspense } from "react";
import { getAllEntries, getMolecules, getWorksheets } from "@/lib/content/load";
import { toLibraryEntries } from "@/components/library/entry-card";
import { EntryGridSkeleton } from "@/components/library/entry-grid";
import { LibraryView } from "@/components/library/library-view";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = {
  title: "Molecules",
  description:
    "The molecule library — structure, formula and biological role for each entry, with related concepts and practice worksheets.",
};

export default function MoleculesPage() {
  const molecules = getMolecules();

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Molecules"
        description="Structure, formula and role in the cell. Selecting a card opens a quick summary — open the full page for the explanation."
      />

      {/* Suspense is required: the view reads `useSearchParams()` and this export is static. */}
      <Suspense fallback={<EntryGridSkeleton />}>
        <LibraryView
          scope="molecules"
          entries={toLibraryEntries(molecules, getAllEntries())}
          worksheets={getWorksheets()}
        />
      </Suspense>
    </div>
  );
}
