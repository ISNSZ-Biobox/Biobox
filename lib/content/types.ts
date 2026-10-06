import type { Card, EntryType, Worksheet } from "./schema";

export type Entry = {
  /** Filename without extension — also the URL slug. */
  slug: string;
  type: EntryType;
  title: string;
  summary: string;
  /** Topic group id from `content/taxonomy.ts` (`UNITS`). */
  unit: string;
  /** Field of biology id from `CATEGORIES`. Every entry type may set one. */
  category?: string;
  /** Biological role ids from `FUNCTIONS`. */
  functions: string[];
  /** Hero image, a site path under `/images/`. */
  image?: string;
  /** Optional question/answer pairs for recall practice. */
  cards: Card[];
  /** Molecules only: id from `MOLECULE_TYPES`. */
  moleculeType?: string;
  /** Molecules only: optional id from `SUBTYPES`. */
  subtype?: string;
  /** Molecules only. */
  formula?: string;
  /** Case studies only. */
  location?: string;
  /** Case studies only: species or groups involved. */
  organisms: string[];
  /** Case studies only: id from `ISSUES`. */
  issue?: string;
  /** Hidden search keywords only — never a filter axis. */
  aliases: string[];
  tags: string[];
  related: string[];
  worksheets: string[];
  featured: boolean;
  updated?: string;
  /** Raw MDX body, rendered by the entry detail view. */
  body: string;
  /** Canonical route for this entry. */
  href: string;
};

export type { Card, EntryType, Worksheet };

export type SearchDoc = {
  id: string;
  kind: "molecule" | "concept" | "case-study" | "worksheet";
  title: string;
  summary: string;
  /** Lowercased haystack: title + aliases + tags + taxonomy labels + summary. */
  haystack: string;
  href: string;
};
