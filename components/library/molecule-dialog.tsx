"use client";

import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EntryTypeBadge, FormulaStatement, TagChip } from "@/components/library/entry-badges";
import { BookmarkButton } from "@/components/progress/bookmark-button";
import {
  CATEGORIES,
  FUNCTIONS,
  ISSUES,
  MOLECULE_TYPES,
  SUBTYPES,
  UNITS,
  labelOf,
} from "@/content/taxonomy";
import type { LibraryEntry } from "@/components/library/entry-card";
import type { Worksheet } from "@/lib/content/types";

/**
 * Molecule popup, entirely driven by `?entry=<slug>`.
 *
 * No entry body is rendered here: `MDXContent` is a server component
 * (next-mdx-remote/rsc) and this file is in the client bundle. The dialog shows
 * the structured fields; the full page renders the prose.
 */
export function MoleculeDialog({
  entry,
  worksheets,
  onOpenChange,
}: {
  /** The open molecule, or `null` when the `entry` query param is absent/unknown. */
  entry: LibraryEntry | null;
  /** Full worksheet manifest; filtered down to this entry's ids. */
  worksheets: Worksheet[];
  onOpenChange: (open: boolean) => void;
}) {
  // Nothing to show → nothing to mount. Radix still plays the enter animation
  // when a card opens the dialog.
  if (!entry) return null;

  const entryWorksheets = worksheets.filter((w) => entry.worksheets.includes(w.id));

  // Frontmatter stores taxonomy ids; the dialog shows the labels.
  const meta = [
    labelOf(UNITS, entry.unit),
    labelOf(CATEGORIES, entry.category),
    labelOf(MOLECULE_TYPES, entry.moleculeType),
    labelOf(SUBTYPES, entry.subtype),
    labelOf(ISSUES, entry.issue),
  ].filter((value): value is string => Boolean(value));

  return (
    <Dialog open onOpenChange={onOpenChange}>
      {/*
        `95dvh`: the popup holds the whole summary, the aliases and the formula row, and at
        320x568 (the narrowest, shortest combination still worth supporting) that content
        needs 529px. 95% of 568 is 540, so it fits without a scrollbar; anything lower left
        the last line below the fold. The cap only bites on screens shorter than ~557px —
        on any taller screen the dialog is content-sized anyway.
      */}
      <DialogContent className="max-h-[95dvh] gap-4 overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <EntryTypeBadge type={entry.type} />
            {meta.length ? (
              <span className="text-xs text-muted-foreground">{meta.join(" · ")}</span>
            ) : null}
          </div>
          <DialogTitle className="text-lg tracking-tight">{entry.title}</DialogTitle>
          <DialogDescription>{entry.summary}</DialogDescription>
        </DialogHeader>

        {entry.aliases.length ? (
          <p className="-mt-2 text-xs text-muted-foreground">
            Also known as: {entry.aliases.join(", ")}
          </p>
        ) : null}

        {/*
          The formula sits in the introduction rather than in the badge row above: on a
          single-entry view it is read once and in full, so it gets a label and its own
          line. Grid cards keep the compact `FormulaBadge` — there it has to stay
          scannable across many cards.
        */}
        {entry.formula ? <FormulaStatement className="-mt-2" formula={entry.formula} /> : null}

        {entry.related.length ? (
          <section>
            <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Related
            </h3>
            <ul className="mt-2 flex flex-wrap items-center gap-1.5">
              {entry.related.map((related) => (
                <li key={related.slug}>
                  <Link
                    href={related.href}
                    className="inline-flex items-center rounded-md border border-border px-2 py-1 text-xs text-foreground transition-colors hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                  >
                    {related.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {entryWorksheets.length ? (
          <section>
            <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Worksheets
            </h3>
            <ul className="mt-2 space-y-1.5">
              {entryWorksheets.map((worksheet) => (
                <li key={worksheet.id}>
                  <Link
                    href={`/resources/practice/?worksheet=${worksheet.id}`}
                    className="flex items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm transition-colors hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                  >
                    <FileText className="size-4 shrink-0 text-primary" aria-hidden />
                    {/* Title only: the description is long enough to widen this row past the
                        popup, and the worksheet name already says what it is. */}
                    <span className="min-w-0 flex-1 font-medium">{worksheet.title}</span>
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {entry.functions.length ? (
          <ul className="flex flex-wrap items-center gap-1.5">
            {entry.functions.map((id) => (
              <li key={id}>
                <TagChip label={labelOf(FUNCTIONS, id) ?? id} />
              </li>
            ))}
          </ul>
        ) : null}

        {entry.location || entry.organisms.length ? (
          <dl className="space-y-1 text-xs text-muted-foreground">
            {entry.location ? (
              <div>
                <dt className="inline font-medium">Location: </dt>
                <dd className="inline">{entry.location}</dd>
              </div>
            ) : null}
            {entry.organisms.length ? (
              <div>
                <dt className="inline font-medium">Organisms: </dt>
                <dd className="inline">{entry.organisms.join(", ")}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <BookmarkButton slug={entry.slug} showLabel />
          <Link
            href={entry.href}
            className="ml-auto inline-flex items-center gap-1 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            Open full page
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
