import type { Entry, EntryType } from "@/lib/content/types";

/**
 * Light projection of an `Entry` that is safe to hand to client components.
 *
 * `body` (the whole MDX source) and the cross-reference lists stay on the server:
 * they are the only heavy fields, and nothing on the dashboard renders them.
 */
export type EntrySummary = {
  slug: string;
  type: EntryType;
  title: string;
  summary: string;
  /** Topic group id from `content/taxonomy.ts`. */
  unit: string;
  /** Field of biology id; render with `labelOf(CATEGORIES, …)`. */
  category?: string;
  /** Biological role ids; render with `labelOf(FUNCTIONS, …)`. */
  functions: string[];
  /** Hero image path under `/images/`. */
  image?: string;
  /** Molecules only. */
  moleculeType?: string;
  /** Molecules only. */
  subtype?: string;
  /** Molecules only. */
  formula?: string;
  /** Case studies only. */
  location?: string;
  /** Case studies only. */
  organisms: string[];
  /** Case studies only. */
  issue?: string;
  tags: string[];
  featured: boolean;
  updated?: string;
  /** Canonical route, already trailing-slash terminated. */
  href: string;
};

export function toEntrySummary(entry: Entry): EntrySummary {
  return {
    slug: entry.slug,
    type: entry.type,
    title: entry.title,
    summary: entry.summary,
    unit: entry.unit,
    category: entry.category,
    functions: entry.functions,
    image: entry.image,
    moleculeType: entry.moleculeType,
    subtype: entry.subtype,
    formula: entry.formula,
    location: entry.location,
    organisms: entry.organisms,
    issue: entry.issue,
    tags: entry.tags,
    featured: entry.featured,
    updated: entry.updated,
    href: entry.href,
  };
}

export function toEntrySummaries(entries: Entry[]): EntrySummary[] {
  return entries.map(toEntrySummary);
}

/** Slug -> summary lookup for resolving `progress.recent` / `progress.bookmarked`. */
export function indexBySlug(summaries: EntrySummary[]): Record<string, EntrySummary> {
  const index: Record<string, EntrySummary> = {};
  for (const summary of summaries) index[summary.slug] = summary;
  return index;
}
