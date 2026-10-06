import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getEntriesByUnit, getUnits } from "@/lib/content/load";

export const metadata: Metadata = {
  title: "Units",
  description: "Review the library one topic group at a time.",
};

export default function UnitsPage() {
  const units = getUnits();

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">Units</h1>
        <p className="measure text-muted-foreground">
          Pick a unit to see every concept, molecule and case study in it, or to start flashcards
          for just that unit.
        </p>
      </header>

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {units.map((unit) => {
          const entries = getEntriesByUnit(unit.id);
          const counts = {
            concept: entries.filter((e) => e.type === "concept").length,
            molecule: entries.filter((e) => e.type === "molecule").length,
            "case-study": entries.filter((e) => e.type === "case-study").length,
          };
          const empty = unit.count === 0;
          return (
            <li key={unit.id}>
              <Link
                href={unit.href}
                aria-disabled={empty || undefined}
                className="group flex h-full flex-col rounded-xl border border-border bg-card p-5 transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-sm"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-heading text-lg font-semibold tracking-tight">{unit.label}</span>
                  <ArrowRight
                    className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden
                  />
                </span>
                <span className="tabular mt-1 text-sm text-muted-foreground">
                  {empty
                    ? "No entries yet"
                    : `${unit.count} ${unit.count === 1 ? "entry" : "entries"}`}
                </span>
                {!empty ? (
                  <span className="tabular mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>
                      <span className="font-medium text-concept">{counts.concept}</span> concepts
                    </span>
                    <span>
                      <span className="font-medium text-molecule">{counts.molecule}</span> molecules
                    </span>
                    <span>
                      <span className="font-medium text-case">{counts["case-study"]}</span> case studies
                    </span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
