"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  EntryTypeBadge,
  FormulaBadge,
  TagChip,
} from "@/components/library/entry-badges";
import { BookmarkButton } from "@/components/progress/bookmark-button";
import {
  indexBySlug,
  type EntrySummary,
} from "@/components/dashboard/entry-summary";
import { toggleBookmark, useProgress } from "@/lib/progress";


/**
 * The star list, resolved against the summaries the page loaded on the server.
 *
 * `progress.bookmarked` is the source of order, so the newest star stays first —
 * the only ordering the reader actually chose.
 */
export function BookmarksList({ entries }: { entries: EntrySummary[] }) {
  const progress = useProgress();
  const [confirming, setConfirming] = useState(false);
  const bySlug = useMemo(() => indexBySlug(entries), [entries]);

  const bookmarked = progress.bookmarked
    .map((slug) => bySlug[slug])
    .filter((entry): entry is EntrySummary => entry !== undefined);

  function removeAll() {
    // Deliberately not `clearProgress()`: that would also wipe card results
    // and recent history. Un-starring one slug at a time touches bookmarks only.
    for (const entry of bookmarked) toggleBookmark(entry.slug);
    setConfirming(false);
  }

  if (bookmarked.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card/50 px-6 py-14 text-center">
        <div className="flex size-10 items-center justify-center rounded-4xl bg-muted">
          <Star className="size-5 text-muted-foreground" aria-hidden />
        </div>
        <h2 className="font-heading text-base font-medium">No bookmarks yet</h2>
        <p className="measure text-sm text-muted-foreground">
          The star button on any entry saves it here. Bookmarks live in this
          browser only, so nothing is uploaded and nothing is shared.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Button asChild>
            <Link href="/all/">Browse all entries</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/molecules/">Browse molecules</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          <span className="tabular font-medium text-foreground">
            {bookmarked.length}
          </span>{" "}
          {bookmarked.length === 1 ? "entry" : "entries"} bookmarked.
        </p>

        {confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">
              Remove all {bookmarked.length} bookmarks?
            </span>
            <Button variant="destructive" size="sm" onClick={removeAll}>
              Yes, remove
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setConfirming(true)}
          >
            Remove all bookmarks
          </Button>
        )}
      </div>

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {bookmarked.map((entry) => (
          <li key={entry.slug} className="h-full">
            <Card className="h-full gap-3">
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <EntryTypeBadge type={entry.type} />
                  {entry.formula ? <FormulaBadge formula={entry.formula} /> : null}
                  {entry.category ? <TagChip label={entry.category} /> : null}
                </div>
                <CardTitle className="font-heading text-base leading-snug font-medium text-pretty">
                  {/* Card title with the same hover/focus treatment as the library cards; the
                      whole title is the only affordance on a bookmarked card. */}
                  <Link
                    href={entry.href}
                    className="rounded-sm transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                  >
                    {entry.title}
                  </Link>
                </CardTitle>
                <CardDescription className="line-clamp-2">
                  {entry.summary}
                </CardDescription>
              </CardHeader>


              <CardFooter className="justify-between gap-2">
                <BookmarkButton slug={entry.slug} showLabel />
              </CardFooter>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
