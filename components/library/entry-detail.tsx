import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUp, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EntryTypeBadge, FormulaBadge, TagChip } from "@/components/library/entry-badges";
import { BookmarkButton } from "@/components/progress/bookmark-button";
import { MDXContent } from "@/components/mdx/mdx-content";
import { cn } from "@/lib/utils";
import { slugifyHeading } from "@/lib/slug";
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

type Heading = { id: string; text: string; depth: 2 | 3 };

/** `<Section name="Key terms">` — the required-section marker in an entry body. */
const SECTION_OPEN = /<Section\s+name=["']([^"']+)["']/;

/**
 * Pull the on-page headings out of the raw MDX body.
 *
 * Two sources: `##` / `###` Markdown headings (which `rehype-slug` stamps with an
 * id) and `<Section name="…">` blocks (whose `id` is stamped by the `Section`
 * component using the same slugger — see `lib/slug.ts`). Both are collected in
 * body order so the table of contents matches the rendered page.
 */
export function extractHeadings(body: string): Heading[] {
  const headings: Heading[] = [];
  const used = new Map<string, number>();

  const push = (text: string, depth: 2 | 3) => {
    const slug = slugifyHeading(text);
    const seen = used.get(slug) ?? 0;
    used.set(slug, seen + 1);
    headings.push({
      id: seen === 0 ? slug : `${slug}-${seen}`,
      text,
      depth,
    });
  };

  for (const line of body.split("\n")) {
    const section = SECTION_OPEN.exec(line);
    if (section) {
      const text = section[1].trim();
      if (text) push(text, 2);
      continue;
    }

    const match = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;

    const text = match[2]
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // links -> their label
      .replace(/[*_`~]/g, "")
      .trim();
    if (!text) continue;

    push(text, match[1].length === 2 ? 2 : 3);
  }

  return headings;
}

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
        {entry.formula ? <FormulaBadge formula={entry.formula} /> : null}
        {meta.length ? (
          <span className="text-xs text-muted-foreground">{meta.join(" · ")}</span>
        ) : null}
        {entry.updated ? (
          <span className="tabular text-xs text-muted-foreground">Updated {entry.updated}</span>
        ) : null}
      </div>

      <h1 className="mt-3 font-heading text-2xl font-semibold tracking-tight text-pretty sm:text-3xl">{entry.title}</h1>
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

      <div className="mt-8 xl:flex xl:items-start xl:gap-10">
        <div className="min-w-0 flex-1">
          <article>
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
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{worksheet.title}</span>
                        <span className="block truncate text-sm text-muted-foreground">
                          {worksheet.description}
                        </span>
                      </span>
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

        {/*
          P1-4 — the sidebar table of contents below is `xl`-only, so 1024px laptops and every
          phone had no section navigation at all, which is exactly when a long entry needs it
          ("jump me to Key terms"). This native `<details>` supplies the same links below `xl`:
          no JavaScript, no dependency, and collapsed by default so it does not push the prose
          down the page.
        */}
        {headings.length ? (
          <details className="mt-6 rounded-lg border border-border bg-card px-4 py-3 xl:hidden">
            <summary className="cursor-pointer text-sm font-medium">On this page</summary>
            <ul className="mt-2 space-y-0.5">
              {headings.map((heading) => (
                <li key={heading.id}>
                  <a
                    href={`#${heading.id}`}
                    className={cn(
                      "block rounded-sm py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                      heading.depth === 3 && "pl-4",
                    )}
                  >
                    {heading.text}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {headings.length ? (
          <aside className="hidden xl:block xl:w-56 xl:shrink-0">
            {/* Offset from the sticky header, not from a hard-coded 24: header height plus
                2.5rem of breathing room. */}
            <nav aria-label="On this page" className="sticky top-[calc(var(--header-h)+2.5rem)]">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                On this page
              </p>
              <ul className="mt-2 space-y-0.5 border-l border-border">
                {headings.map((heading) => (
                  <li key={heading.id}>
                    <a
                      href={`#${heading.id}`}
                      className={cn(
                        "-ml-px block border-l border-transparent py-1 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                        heading.depth === 2 ? "pl-3" : "pl-6",
                      )}
                    >
                      {heading.text}
                    </a>
                  </li>
                ))}
              </ul>
              <a
                href="#top"
                className="mt-3 inline-flex items-center gap-1 rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                <ArrowUp className="size-3" aria-hidden />
                Back to top
              </a>
            </nav>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
