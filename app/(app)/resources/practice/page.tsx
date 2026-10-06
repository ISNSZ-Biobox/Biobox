import type { Metadata } from "next";
import { Suspense } from "react";
import { PracticeBrowser } from "@/components/worksheets/practice-browser";
import { WorksheetCard } from "@/components/worksheets/worksheet-card";
import { getWorksheets } from "@/lib/content/load";

export const metadata: Metadata = {
  title: "Practice",
  description:
    "Printable biology worksheets with answer keys, viewable in the page or downloadable as PDFs.",
};

export default function PracticePage() {
  const worksheets = getWorksheets();

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          Practice
        </h1>
        <p className="measure text-muted-foreground">
          Printable question sets. Open one in the viewer to work through it here,
          or download the PDF and print it.
        </p>
      </header>

      <section aria-labelledby="worksheet-library" className="space-y-3">
        <h2
          id="worksheet-library"
          className="font-heading text-lg font-medium tracking-tight"
        >
          Worksheet library
        </h2>

        {worksheets.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No worksheets are listed yet. Add a PDF to public/worksheets and
            describe it in content/worksheets.json.
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {worksheets.map((worksheet) => (
              <li key={worksheet.id} className="h-full">
                <WorksheetCard worksheet={worksheet} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/*
        The grid above is static HTML; only the viewer responds to `?worksheet=`.
        It reads the query string with `useSearchParams()`, which needs a Suspense
        boundary to survive `output: "export"`.
      */}
      <Suspense fallback={null}>
        <PracticeBrowser worksheets={worksheets} />
      </Suspense>
    </div>
  );
}
