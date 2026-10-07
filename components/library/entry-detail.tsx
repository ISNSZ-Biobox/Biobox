import Link from "next/link";
import { ArrowLeft, ArrowRight, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EntryTypeBadge, TagChip } from "@/components/library/entry-badges";
import { TableOfContents } from "@/components/table-of-contents";
import { BookmarkButton } from "@/components/progress/bookmark-button";
import { MDXContent } from "@/components/mdx/mdx-content";
import { extractHeadings } from "@/lib/headings";
import {
  CATEGORIES,
  FUNCTIONS,
  ISSUES,
  MOLECULE_TYPES,
  SUBTYPES,
  UNITS,
  labelOf,
} from "@/content/taxonomy";
import type { Entry, EntryType, Worksheet } from "@/lib/content/types";

/**
 * On-page headings, extracted from the raw body.
 *
 * The implementation moved to `lib/headings.ts` when the docs view needed the
 * same thing: two tables of contents that must agree about which ids exist
 * cannot be two copies of the same regex. Re-exported here so this module's
 * public surface is unchanged.
 */
export { extractHeadings };
export type { Heading } from "@/lib/headings";

function worksheetHref(id: string): string {
  return `/resources/practice/?worksheet=${id}`;
}

/** Browse route an entry belongs to, for the back link. */
function browseRoute(type: EntryType): { href: string; label: string } {
  switch (type) {
    case "molecule":
      return { href: "/molecules/", label: "All molecules" };
    case "case-study":
      return { href: "/case-studies/", label: "All case studies" };
    default:
      return { href: "/concepts/", label: "All concepts" };
  }
}

/**
 * Shared entry view for `/molecules/[slug]/`, `/concepts/[slug]/` and
 * `/case-studies/[slug]/`.
 *
 * Server-compatible on purpose: it renders `MDXContent` (a next-mdx-remote RSC
 * component) and the `BookmarkButton` client leaf.
 */
export function EntryDetail({
  entry,
  related,
  worksheets,
}: {
  entry: Entry;
  related: Entry[];
  worksheets: Worksheet[];
}) {
  const headings = extractHeadings(entry.body);
  const back = browseRoute(entry.type);
  const firstWorksheet = worksheets[0];

  // Taxonomy ids are stored in frontmatter; students read the labels.
  const meta = [
    labelOf(UNITS, entry.unit),
    labelOf(CATEGORIES, entry.category),
    labelOf(MOLECULE_TYPES, entry.moleculeType),
    labelOf(SUBTYPES, entry.subtype),
    labelOf(ISSUES, entry.issue),
  ].filter((value): value is string => Boolean(value));

  return (
    /*
      One reading measure for the whole page. The prose column and the `xl` table of
      contents share `max-w-4xl`, so at `xl` the prose column fills its side of the flex row
      (≈62 characters at the prose size, inside the 45–75 target) and sits exactly one
      `gap-10` from the TOC — previously the column was ~890px while the prose only used
      ~650px, leaving a ~240px dead band between text and TOC.

      The width lives here rather than on the article row because the `h1`, the badges and
      the worksheet band sit above the two-column row; constraining only the row would leave
      them full-width and visibly out of step with the prose.
    */
    <div id="top" className="mx-auto max-w-4xl pb-6">
      <Link
        href={back.href}
        className="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {back.label}
      </Link>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <EntryTypeBadge type={entry.type} />
        {/*
          No formula chip here any more: this page states the formula inside the entry's
          own facts table (see `content/molecules/atp.mdx` / `water.mdx`), which is where
          a reader looks for it. The compact chip stays on the grid cards, where it has to
          be scannable down a column.
        */}
        {meta.length ? (
          <span className="text-xs text-muted-foreground">{meta.join(" · ")}</span>
        ) : null}
        {entry.updated ? (
          <span className="tabular text-xs text-muted-foreground">Updated {entry.updated}</span>
        ) : null}
      </div>

      {/*
        The two-column row starts at the title rather than below the body, so the table
        of contents sits in the page's top-right corner, level with the `h1`.

        Dropping `items-start` is what makes the aside sticky-able: with it, the aside
        was only as tall as the nav inside it, so the sticky nav had no room to travel
        and the contents scrolled away like any other block. Stretched, the aside spans
        the prose, and the nav can hold its place for the whole page.
      */}
      <div className="mt-3 xl:flex xl:gap-10">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-pretty sm:text-3xl">
            {entry.title}
          </h1>
          <p className="measure mt-2 text-muted-foreground">{entry.summary}</p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <BookmarkButton slug={entry.slug} showLabel />
          </div>

          {entry.image ? (
            /*
              A4 — explicit 2:1 box so the hero cannot shift the page as it loads; `h-auto` lets the
              intrinsic ratio set the height once known.
            */
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={entry.image}
              alt={entry.title}
              loading="lazy"
              width={1200}
              height={600}
              className="mt-6 h-auto w-full max-w-2xl rounded-lg border border-border bg-card"
            />
          ) : null}

          {firstWorksheet ? (
            <Link
              href={worksheetHref(firstWorksheet.id)}
              className="mt-6 flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 transition-colors hover:border-primary/50 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
            >
              <FileText className="size-4 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium tracking-wide text-primary uppercase">
                  Practice this entry
                </span>
                <span className="block font-medium">{firstWorksheet.title}</span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-primary" aria-hidden />
            </Link>
          ) : null}

          <article className="mt-8">
            <MDXContent source={entry.body} />
          </article>

          {entry.aliases.length ? (
            <p className="measure mt-8 text-sm text-muted-foreground">
              Also known as: {entry.aliases.join(", ")}
            </p>
          ) : null}

          {entry.location ? (
            <p className="measure mt-1 text-sm text-muted-foreground">
              Location: {entry.location}
            </p>
          ) : null}

          {entry.organisms.length ? (
            <p className="measure mt-1 text-sm text-muted-foreground">
              Organisms: {entry.organisms.join(", ")}
            </p>
          ) : null}

          {entry.functions.length ? (
            <div className="mt-4">
              <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Functions
              </h2>
              <ul className="mt-2 flex flex-wrap items-center gap-1.5">
                {entry.functions.map((id) => (
                  <li key={id}>
                    <TagChip label={labelOf(FUNCTIONS, id) ?? id} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {related.length ? (
            <div className="mt-8">
              <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Related entries
              </h2>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {related.map((item) => (
                  <li key={item.slug}>
                    <Link
                      href={item.href}
                      className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 transition-colors hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                    >
                      <EntryTypeBadge type={item.type} />
                      <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
                      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {worksheets.length ? (
            <div className="mt-8">
              <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Worksheets
              </h2>
              <ul className="mt-2 space-y-2">
                {worksheets.map((worksheet) => (
                  <li key={worksheet.id}>
                    <Link
                      href={worksheetHref(worksheet.id)}
                      className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 transition-colors hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                    >
                      <FileText className="size-4 shrink-0 text-primary" aria-hidden />
                      {/* Title only — see the same row in `molecule-dialog.tsx`. */}
                      <span className="min-w-0 flex-1 font-medium">{worksheet.title}</span>
                      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/*
            P1-10 — this block used to say "Practice this topic" and sit below a worksheet link
            that said "Practice worksheet": two actions on one screen, both starting with
            "Practice", both pointing at the worksheet area. They now say different things —
            the link above is a specific sheet, this one is the whole library — and when a
            worksheet for this entry already exists above, this drops to a secondary text link
            rather than competing with it for attention.
          */}
          <div className="mt-10 rounded-lg border border-border bg-card p-5">
            <h2 className="text-sm font-semibold">
              {firstWorksheet ? "More practice" : "Practice this topic"}
            </h2>
            <p className="measure mt-1 text-sm text-muted-foreground">
              Work through exam-style questions and worked answer keys on {entry.title}.
            </p>
            {firstWorksheet ? (
              <Link
                href="/resources/practice/"
                className="mt-3 inline-flex items-center gap-1 rounded-sm text-sm font-medium text-primary transition-[text-decoration-thickness] hover:underline hover:decoration-2 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                Browse all worksheets
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            ) : (
              <Button asChild className="mt-3">
                <Link href="/resources/practice/">
                  Browse all worksheets
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </Button>
            )}
          </div>
        </div>

        {headings.length ? <TableOfContents headings={headings} /> : null}
      </div>
    </div>
  );
}
