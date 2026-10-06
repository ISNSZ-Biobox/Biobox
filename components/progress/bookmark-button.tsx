"use client";

import { Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { isBookmarked, toggleBookmark, useProgress } from "@/lib/progress";

/** Star toggle for the local bookmarks list. */
export function BookmarkButton({
  slug,
  showLabel = false,
  className,
}: {
  slug: string;
  showLabel?: boolean;
  className?: string;
}) {
  const progress = useProgress();
  const bookmarked = isBookmarked(progress, slug);
  const label = bookmarked ? "Remove bookmark" : "Bookmark this entry";

  const icon = (
    <Star
      className={cn("size-4", bookmarked && "fill-current")}
      aria-hidden
    />
  );

  if (showLabel) {
    return (
      <button
        type="button"
        onClick={() => toggleBookmark(slug)}
        aria-pressed={bookmarked}
        title={label}
        className={cn(
          "inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
          bookmarked
            ? "border-primary/40 bg-primary/10 text-primary"
            : "border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground",
          className,
        )}
      >
        {icon}
        {bookmarked ? "Bookmarked" : "Bookmark"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => toggleBookmark(slug)}
      aria-pressed={bookmarked}
      aria-label={label}
      title={label}
      className={cn(
        "flex size-6 items-center justify-center rounded-[5px] transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
        // Solid `muted-foreground`, not `/50`: at 50% over `--card` the unset star fell below
        // the 3:1 non-text contrast floor and was hard to find at size-6 on a card — and it is
        // the only secondary action on a card, plus the sole entry point to the bookmarks page.
        bookmarked
          ? "text-primary"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
        className,
      )}
    >
      {icon}
    </button>
  );
}
