"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Heading } from "@/lib/headings";

/*
  The page's "On this page" contents, shared by the entry view
  (`components/library/entry-detail.tsx`) and the docs view
  (`components/docs/doc-page.tsx`).

  Two renderings of the same list. The sticky aside is `xl`-only, so a laptop screen or
  a phone would otherwise have no section navigation at all — exactly when a long page
  needs it. The native `<details>` supplies the same links below `xl`: no dependency,
  and collapsed by default so it does not push the prose down the page.

  The client boundary exists for one thing: which sections are marked
  (`useMarkedHeadings` below). Both renderings stay in the server HTML and the links
  work with JavaScript off; the marking is the only enhancement.
*/

/**
 * The id of the section to mark: where the reader is, and nothing else.
 *
 * One name, never two. The rail answers one question — "where am I?" — and a rail that names
 * two sections stops separating the one being read from the one merely next in line. On a
 * window tall enough to show half the page that second name lights up most of the list, and
 * the reader has to work out which of the marked rows is theirs. One name is also what the
 * entry pages show, so every page that carries this rail reads the same way.
 *
 * Which section that is, in priority order:
 *
 * 1. The one the reader asked for by name — a TOC click or a deep link. Geometry cannot know
 *    that: a click in a window tall enough to show the whole page moves nothing, and the
 *    reading line stays on whatever section was already in the middle.
 * 2. At the foot of a page that scrolls, the last section. The reader has read to the end, and
 *    the last section's heading is usually just below the reading line while its body is on
 *    screen, so the reading line would name the section above it.
 * 3. Otherwise, the section the reading line — the middle of the screen — falls in.
 */
function useMarkedHeadings(headings: Heading[]): string[] {
  const [marked, setMarked] = useState<string[]>(() => (headings[0] ? [headings[0].id] : []));

  /* The section named by the URL fragment — a TOC click or a deep link. State rather than a
     ref: a hash change has to re-run the measurement below, and on a page short enough not to
     scroll there is no scroll event to do that for us. `arrived` tells "the browser is still
     animating to it" apart from "the reader has scrolled away from it" — see `update`. */
  const [requested, setRequested] = useState<string | null>(null);
  const arrived = useRef(false);

  useEffect(() => {
    const request = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      arrived.current = false;
      setRequested(headings.some((heading) => heading.id === id) ? id : null);
    };
    /* Reader gestures drop a pin that is still travelling: these never fire for the browser's
       own jump to an anchor, so they are the signal that the reader has taken over. */
    const release = () => {
      arrived.current = false;
      setRequested(null);
    };

    request();
    window.addEventListener("hashchange", request);
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("touchstart", release, { passive: true });
    window.addEventListener("keydown", release);
    return () => {
      window.removeEventListener("hashchange", request);
      window.removeEventListener("wheel", release);
      window.removeEventListener("touchstart", release);
      window.removeEventListener("keydown", release);
    };
  }, [headings]);

  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;

      const viewport = window.innerHeight;

      /* Read every heading in one pass, then compare: `getBoundingClientRect` forces layout,
         and interleaving reads with the loop below would read it twice per heading. Headings
         move as fonts load, images arrive or the window resizes, so this is measured fresh
         each time rather than cached. */
      const starts = headings.map(
        (heading) => document.getElementById(heading.id)?.getBoundingClientRect().top ?? null,
      );

      const present: { id: string; start: number }[] = [];
      for (let i = 0; i < headings.length; i++) {
        const start = starts[i];
        if (start !== null) present.push({ id: headings[i].id, start });
      }
      if (!present.length) return;

      /* A section runs from its own heading to the next one; the last runs to the page end.
         `shows` is how much of it is on screen — the heading alone would read a section as off
         screen while its whole body is in front of the reader, which is what happens to the
         last section once the page cannot scroll any further. */
      const endOf = (index: number) => present[index + 1]?.start ?? Number.POSITIVE_INFINITY;
      const shows = (index: number) =>
        Math.max(0, Math.min(endOf(index), viewport) - Math.max(present[index].start, 0));

      const readingLine = viewport / 2;
      let current = 0;
      for (let i = 0; i < present.length; i++) {
        if (present[i].start <= readingLine) current = i;
        else break; // document order
      }

      const scrollableBy = document.documentElement.scrollHeight - viewport;
      if (scrollableBy > 2 && window.scrollY >= scrollableBy - 2) {
        current = present.length - 1; // at the foot the reader is at the end of the page
      }

      const asked = requested ? present.findIndex((section) => section.id === requested) : -1;
      if (asked >= 0) {
        if (shows(asked) > 0) {
          arrived.current = true;
          current = asked;
        } else if (arrived.current) {
          setRequested(null); // on screen and now gone: the reader moved on
        } else {
          current = asked; // still travelling; hold the answer the reader asked for
        }
      }

      const next = [present[current].id];

      setMarked((previous) => (previous.join() === next.join() ? previous : next));
    };

    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [headings, requested]);

  return marked;
}

export function TableOfContents({ headings }: { headings: Heading[] }) {
  const marked = useMarkedHeadings(headings);
  const isMarked = (id: string) => marked.includes(id);
  return (
    <>
      <details className="mt-6 rounded-lg border border-border bg-card px-4 py-3 xl:hidden">
        <summary className="cursor-pointer text-sm font-medium">On this page</summary>
        <ul className="mt-2 space-y-0.5">
          {headings.map((heading) => (
            <li key={heading.id}>
              <a
                href={`#${heading.id}`}
                aria-current={isMarked(heading.id) ? "location" : undefined}
                className={cn(
                  "block rounded-sm py-1 text-sm transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                  heading.depth === 3 && "pl-4",
                  isMarked(heading.id) ? "font-medium text-foreground" : "text-muted-foreground",
                )}
              >
                {heading.text}
              </a>
            </li>
          ))}
        </ul>
      </details>

      <aside className="hidden xl:block xl:w-56 xl:shrink-0">
        {/* Offset from the sticky header, not from a hard-coded 24: header height plus 1.5rem,
            which is also the gap the docs and entry headings have below that header — so the
            list starts level with the `h1` instead of below it.

            The height is capped and scrollable so a page with more sections than fit the
            screen keeps its lower rows reachable instead of running off the bottom. */}
        <nav
          aria-label="On this page"
          className="sticky top-[calc(var(--header-h)+1.5rem)] max-h-[calc(100dvh-var(--header-h)-3rem)] overflow-y-auto"
        >
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            On this page
          </p>
          <ul className="mt-2 space-y-0.5 border-l border-border">
            {headings.map((heading) => (
              <li key={heading.id}>
                {/*
                  The marker is the row's own left border, drawn over the rail via `-ml-px`:
                  one element per row rather than a single element moved around, so nothing
                  has to measure rows to place it.
                */}
                <a
                  href={`#${heading.id}`}
                  aria-current={isMarked(heading.id) ? "location" : undefined}
                  className={cn(
                    "-ml-px block border-l py-1 text-sm transition-colors hover:border-primary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                    heading.depth === 2 ? "pl-3" : "pl-6",
                    isMarked(heading.id)
                      ? "border-primary font-medium text-foreground"
                      : "border-transparent text-muted-foreground",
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
    </>
  );
}
