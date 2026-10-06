import { Skeleton } from "@/components/ui/skeleton";
import { EntryCard, type LibraryEntry } from "@/components/library/entry-card";

/**
 * Browse grid: 1 column on phones, 2 at `md` (768px), 3 at `lg` (1024px).
 */
export function EntryGrid({
  entries,
  onOpen,
}: {
  entries: LibraryEntry[];
  onOpen?: (slug: string) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {entries.map((entry) => (
        <li key={entry.slug} className="h-full">
          <EntryCard entry={entry} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Placeholder grid. Doubles as the `<Suspense>` fallback for the browse routes:
 * with `output: "export"` the prerender has no query string, so the filter state
 * is only known on the client — this is what the user sees in the meantime.
 */
export function EntryGridSkeleton({ count = 6 }: { count?: number }) {
  /*
    These placeholders mirror the real EntryCard box model: `rounded-xl`, `p-4`, a two-line
    clamped summary, and a single trailing bookmark. The previous version drew `rounded-lg`,
    a bordered footer and two action squares — none of which the real card has — so every
    browse load visibly jumped when the data arrived.
  */
  return (
    <div className="py-5" role="status" aria-busy="true">
      <span className="sr-only">Loading entries…</span>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: count }, (_, i) => (
          <div
            key={i}
            className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card"
          >
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-4 w-16" />
              </div>
              <Skeleton className="mt-3 h-5 w-3/4" />
              <Skeleton className="mt-1.5 h-4 w-full" />
              <Skeleton className="mt-1.5 h-4 w-2/3" />
              <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="size-6" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
