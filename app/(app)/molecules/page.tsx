import type { Metadata } from "next";
import { Suspense } from "react";
import { getAllEntries, getMolecules, getWorksheets } from "@/lib/content/load";
import { toLibraryEntries } from "@/components/library/entry-card";
import { EntryGridSkeleton } from "@/components/library/entry-grid";
import { LibraryView } from "@/components/library/library-view";

export const metadata: Metadata = {
  title: "Molecules",
  description:
    "The molecule library — structure, formula and biological role for each entry, with related concepts and practice worksheets.",
};

export default function MoleculesPage() {
  const molecules = getMolecules();

  return (
    <div className="pb-6">
      <header className="pb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Molecules</h1>
        <p className="measure mt-1 text-sm text-muted-foreground">
          Structure, formula and role in the cell. Selecting a card opens a quick summary — open
          the full page for the explanation.
        </p>
      </header>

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
