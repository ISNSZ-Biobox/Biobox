import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { MDXContent } from "@/components/mdx/mdx-content";
import { TableOfContents } from "@/components/table-of-contents";
import { extractHeadings } from "@/lib/headings";
import { cn } from "@/lib/utils";
import type { DocNavItem, DocPage } from "@/lib/docs/types";

const STEP =
  "flex min-w-0 max-w-xs flex-col rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none";

/**
 * One documentation page.
 *
 * Server-rendered on purpose: it renders `MDXContent` (a next-mdx-remote RSC
 * component), which cannot be used from a client component.
 *
 * The body goes through the same `MDXContent` as a reference entry, so a docs
 * page has the whole visual vocabulary available — `Callout`, `KeyPoint`,
 * `Section`, `Steps`, `KeyTerms`, `Compare` — and matches the library's look
 * without a second set of prose styles to keep in sync.
 *
 * There is no "Copy Page" control: clean prose is the deliverable here, and a
 * copy button would be the one piece of the reference layout that exists purely
 * to serve itself.
 */
export function DocPageView({
  page,
  prev,
  next,
}: {
  page: DocPage;
  prev?: DocNavItem;
  next?: DocNavItem;
}) {
  const headings = extractHeadings(page.body);

  return (
    /* `#top` is the target of the TOC's "Back to top"; the reading measure is shared
       with the TOC's column so the prose and the aside are one visual block. */
    <div id="top" className="mx-auto max-w-4xl pb-6">
      {/*
        The row opens at the title rather than below the body, so the table of contents
        sits in the page's top-right corner, level with the `h1`.

        Note the absence of `xl:items-start`: it shrank the aside to the height of the
        nav inside it, which left the sticky nav no room to travel, so the contents
        scrolled off the screen like any other block. Left to stretch, the aside spans
        the prose and the nav holds its place for the whole page.
      */}
      <div className="xl:flex xl:gap-10">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-pretty sm:text-3xl">
            {page.title}
          </h1>
          <p className="measure mt-2 text-muted-foreground">{page.summary}</p>
          {page.updated ? (
            <p className="tabular mt-3 text-xs text-muted-foreground">Updated {page.updated}</p>
          ) : null}

          <article className="mt-8">
            <MDXContent source={page.body} />
          </article>

          {prev || next ? (
            <nav
              aria-label="Docs pagination"
              className="mt-12 flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:justify-between"
            >
              {prev ? (
                <Link href={prev.href} className={STEP}>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ArrowLeft className="size-3.5" aria-hidden />
                    Previous
                  </span>
                  <span className="mt-0.5 truncate font-medium">{prev.title}</span>
                </Link>
              ) : (
                /* Keeps "Next" on the right when there is no previous page. */
                <span aria-hidden className="hidden sm:block" />
              )}
              {next ? (
                <Link href={next.href} className={cn(STEP, "sm:ml-auto sm:items-end sm:text-right")}>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    Next
                    <ArrowRight className="size-3.5" aria-hidden />
                  </span>
                  <span className="mt-0.5 truncate font-medium">{next.title}</span>
                </Link>
              ) : null}
            </nav>
          ) : null}
        </div>

        {/* Two names: a docs page is long reference prose read section by section. */}
        {headings.length ? <TableOfContents headings={headings} maxMarked={2} /> : null}
      </div>
    </div>
  );
}
