"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Clock } from "lucide-react";
import { EntryTypeBadge } from "@/components/library/entry-badges";
import {
  indexBySlug,
  type EntrySummary,
} from "@/components/dashboard/entry-summary";
import { useProgress } from "@/lib/progress";

const MAX_RECENT = 5;

/** Compact one-line entry row, shared by the dashboard's recent and start-here lists. */
export function EntryRow({ entry }: { entry: EntrySummary }) {
  return (
    /*
      `focus-within` lifts the whole row when the inner link takes focus, so the keyboard
      highlight matches the hover treatment (the same pattern as `entry-card`).
    */
    <li className="flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5 transition-colors hover:border-primary/40 hover:bg-accent/40 focus-within:border-primary/40 focus-within:bg-accent/40">
      <EntryTypeBadge type={entry.type} />
      <Link
        href={entry.href}
        className="min-w-0 flex-1 rounded-sm focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
      >
        <span className="block truncate font-medium">{entry.title}</span>
        <span className="hidden truncate text-sm text-muted-foreground sm:block">
          {entry.summary}
        </span>
      </Link>
    </li>
  );
}

/**
 * Entries this browser visited most recently, newest first.
 *
 * Renders nothing at all when there is no history: an empty "Continue where you
 * left off" heading is worse than no heading.
 */
export function DashboardRecent({ entries }: { entries: EntrySummary[] }) {
  const progress = useProgress();
  const bySlug = useMemo(() => indexBySlug(entries), [entries]);

  const recent = progress.recent
    .map((item) => bySlug[item.slug])
    .filter((entry): entry is EntrySummary => entry !== undefined)
    .slice(0, MAX_RECENT);

  if (recent.length === 0) return null;

  return (
    <section aria-labelledby="dashboard-recent" className="space-y-3">
      <div className="flex items-center gap-2">
        <Clock className="size-4 text-muted-foreground" aria-hidden />
        <h2
          id="dashboard-recent"
          className="font-heading text-lg font-medium tracking-tight"
        >
          Continue where you left off
        </h2>
      </div>
      <ul className="space-y-2">
        {recent.map((entry) => (
          <EntryRow key={entry.slug} entry={entry} />
        ))}
      </ul>
    </section>
  );
}
