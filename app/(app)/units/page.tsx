import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/app-shell/page-header";
import { getEntriesByUnit, getUnits } from "@/lib/content/load";

export const metadata: Metadata = {
  title: "Units",
  description: "Review the library one topic group at a time.",
};

export default function UnitsPage() {
  const units = getUnits();

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Units"
        description="Pick a unit to see every concept, molecule and case study in it, or to start flashcards for just that unit."
      />

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {units.map((unit) => {
          const entries = getEntriesByUnit(unit.id);
          const counts = {
            concept: entries.filter((e) => e.type === "concept").length,
            molecule: entries.filter((e) => e.type === "molecule").length,
            "case-study": entries.filter((e) => e.type === "case-study").length,
          };
          const empty = unit.count === 0;

          const cardBody = (
            <>
              <span
                className={
                  empty
                    ? "font-heading text-lg font-semibold tracking-tight text-muted-foreground"
                    : "font-heading text-lg font-semibold tracking-tight"
                }
              >
                {unit.label}
              </span>
              {empty ? null : (
                <ArrowRight
                  className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden
                />
              )}
            </>
          );

          /*
            An empty unit is not a destination, so it is not a link. It used to render as a
            `<Link>` carrying `aria-disabled` and the normal hover lift: the attribute only tells
            assistive tech, so pointer and keyboard users could still land on an empty browse
            page. Now the card is a plain `<div>` — no href, no hover affordance, no tab stop.
          */
          return (
            <li key={unit.id}>
              {empty ? (
                <div className="flex h-full flex-col rounded-xl border border-dashed border-border bg-card/50 p-5">
                  <span className="flex items-center justify-between gap-2">{cardBody}</span>
                  <span className="tabular mt-1 text-sm text-muted-foreground">No entries yet</span>
                </div>
              ) : (
                <Link
                  href={unit.href}
                  className="group flex h-full flex-col rounded-xl border border-border bg-card p-5 transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                >
                  <span className="flex items-center justify-between gap-2">{cardBody}</span>
                  <span className="tabular mt-1 text-sm text-muted-foreground">
                    {unit.count} {unit.count === 1 ? "entry" : "entries"}
                  </span>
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
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
