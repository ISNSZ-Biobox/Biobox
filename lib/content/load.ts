import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import {
  CATEGORIES,
  FUNCTIONS,
  ISSUES,
  MOLECULE_TYPES,
  UNITS,
  type TaxonomyItem,
} from "../../content/taxonomy";
import {
  caseStudyFrontmatter,
  conceptFrontmatter,
  moleculeFrontmatter,
  worksheetManifestSchema,
  type EntryType,
  type Worksheet,
} from "./schema";
import type { Entry, SearchDoc } from "./types";

const CONTENT_ROOT = path.join(process.cwd(), "content");
const WORKSHEETS_MANIFEST = path.join(CONTENT_ROOT, "worksheets.json");

/**
 * One directory per entry type. Loading is per known directory on purpose:
 * `content/_templates/` and any other scratch folder is never read.
 */
const TYPE_DIR: Record<EntryType, string> = {
  molecule: "molecules",
  concept: "concepts",
  "case-study": "case-studies",
};

const TYPE_HREF: Record<EntryType, string> = {
  molecule: "/molecules/",
  concept: "/concepts/",
  "case-study": "/case-studies/",
};

/* ------------------------------------------------------------------ *
 * Validation helpers
 * ------------------------------------------------------------------ */

export class ContentError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(
      `Content validation failed with ${problems.length} problem${
        problems.length === 1 ? "" : "s"
      }:\n\n${problems.map((p) => `  • ${p}`).join("\n\n")}\n`,
    );
    this.name = "ContentError";
    this.problems = problems;
  }
}

/** Turn a zod error into one readable line per offending field. */
function formatZodIssues(file: string, error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const field = issue.path.length ? issue.path.join(".") : "(frontmatter)";
    return `${file}\n      ${field}: ${issue.message}`;
  });
}

/** `content/case-studies/lake-erie.mdx` — the real directory, never a guessed plural. */
export function entryFilePath(entry: Pick<Entry, "type" | "slug">): string {
  return `content/${TYPE_DIR[entry.type]}/${entry.slug}.mdx`;
}

function listMdx(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".mdx") || f.endsWith(".md"))
    .sort();
}

/* ------------------------------------------------------------------ *
 * Raw loading
 * ------------------------------------------------------------------ */

function loadEntryFile(dir: string, file: string, type: EntryType): Entry {
  const full = path.join(dir, file);
  const rel = path.relative(process.cwd(), full);
  const slug = file.replace(/\.mdx?$/, "");
  const source = fs.readFileSync(full, "utf8");
  const { data, content } = matter(source);

  const input = { ...data, type };
  const parsed =
    type === "molecule"
      ? moleculeFrontmatter.safeParse(input)
      : type === "concept"
        ? conceptFrontmatter.safeParse(input)
        : caseStudyFrontmatter.safeParse(input);

  if (!parsed.success) {
    throw new ContentError(formatZodIssues(rel, parsed.error));
  }

  const fm = parsed.data;
  const body = content.trim();

  if (!body) {
    throw new ContentError([
      `${rel}\n      body: entry has no MDX body. Add at least one paragraph — cards link here as the full explanation.`,
    ]);
  }

  const molecule = fm.type === "molecule" ? fm : undefined;
  const caseStudy = fm.type === "case-study" ? fm : undefined;

  return {
    slug,
    type,
    title: fm.title,
    summary: fm.summary,
    unit: fm.unit,
    category: fm.category,
    functions: fm.functions,
    image: fm.image,
    cards: fm.cards,
    moleculeType: molecule?.moleculeType,
    subtype: molecule?.subtype,
    formula: molecule?.formula,
    location: caseStudy?.location,
    organisms: caseStudy?.organisms ?? [],
    issue: caseStudy?.issue,
    aliases: fm.aliases,
    tags: fm.tags,
    related: fm.related,
    worksheets: fm.worksheets,
    featured: fm.featured,
    updated: fm.updated,
    body,
    href: `${TYPE_HREF[type]}${slug}/`,
  };
}

function loadEntries(): Entry[] {
  const load = (dir: string, type: EntryType) => {
    const full = path.join(CONTENT_ROOT, dir);
    return listMdx(full).map((f) => loadEntryFile(full, f, type));
  };

  return [
    ...load(TYPE_DIR.molecule, "molecule"),
    ...load(TYPE_DIR.concept, "concept"),
    ...load(TYPE_DIR["case-study"], "case-study"),
  ];
}

function loadWorksheets(): Worksheet[] {
  if (!fs.existsSync(WORKSHEETS_MANIFEST)) return [];
  const raw = JSON.parse(fs.readFileSync(WORKSHEETS_MANIFEST, "utf8"));
  const parsed = worksheetManifestSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ContentError(formatZodIssues("content/worksheets.json", parsed.error));
  }
  return parsed.data;
}

/* ------------------------------------------------------------------ *
 * Referential integrity
 *
 * Cheap to check, and it is the class of mistake that is otherwise invisible:
 * a typo'd slug silently renders as a dead link.
 * ------------------------------------------------------------------ */

function checkIntegrity(
  entries: Entry[],
  worksheets: Worksheet[],
): string[] {
  const problems: string[] = [];
  const slugs = new Set(entries.map((e) => e.slug));
  const worksheetIds = new Set(worksheets.map((w) => w.id));
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();

  for (const entry of entries) {
    const where = entryFilePath(entry);

    if (seenSlugs.has(entry.slug)) {
      problems.push(
        `${where}\n      slug: duplicate slug "${entry.slug}" — another entry already defines it.`,
      );
    }
    seenSlugs.add(entry.slug);

    for (const rel of entry.related) {
      if (rel === entry.slug) {
        problems.push(`${where}\n      related: cannot reference itself ("${rel}").`);
      } else if (!slugs.has(rel)) {
        problems.push(
          `${where}\n      related: "${rel}" does not match any entry slug.`,
        );
      }
    }

    for (const id of entry.worksheets) {
      if (!worksheetIds.has(id)) {
        problems.push(
          `${where}\n      worksheets: "${id}" is not an id in content/worksheets.json.`,
        );
      }
    }
  }

  for (const w of worksheets) {
    if (seenIds.has(w.id)) {
      problems.push(`content/worksheets.json\n      id: duplicate id "${w.id}".`);
    }
    seenIds.add(w.id);

    const pdf = path.join(process.cwd(), "public", w.file.replace(/^\//, ""));
    if (!fs.existsSync(pdf)) {
      problems.push(
        `content/worksheets.json\n      file: "${w.file}" not found in public/${w.file.replace(/^\//, "")}.`,
      );
    }
    if (w.answerKey) {
      const key = path.join(process.cwd(), "public", w.answerKey.replace(/^\//, ""));
      if (!fs.existsSync(key)) {
        problems.push(
          `content/worksheets.json\n      answerKey: "${w.answerKey}" not found in public/.`,
        );
      }
    }
  }

  return problems;
}

/* ------------------------------------------------------------------ *
 * Public API — all memoized at module scope so a static build reads
 * the filesystem exactly once.
 * ------------------------------------------------------------------ */

/**
 * Everything the site derives from the file tree, computed once per process.
 * Caching the derived views — not just the raw entries — is what stops a static
 * build from re-sorting and re-scanning the library on every route.
 *
 * The arrays are shared: callers must copy before mutating.
 */
type ContentCache = {
  entries: Entry[];
  /** Title-sorted view — backs `getAllEntries()` and every `get*()` reader. */
  sortedEntries: Entry[];
  bySlug: Map<string, Entry>;
  worksheets: Worksheet[];
  worksheetById: Map<string, Worksheet>;
  units: UnitSummary[];
  facetOptions: Record<FacetKey, FacetOption[]>;
  navItems: { units: NavItem[]; moleculeTypes: NavItem[] };
  searchIndex: SearchDoc[];
};

let cache: ContentCache | null = null;

function load(): ContentCache {
  if (cache) return cache;

  const entries = loadEntries();
  const worksheets = loadWorksheets();

  const problems = checkIntegrity(entries, worksheets);
  if (problems.length) throw new ContentError(problems);

  const units = computeUnits(entries);
  const facetOptions = computeFacetOptions(entries);

  cache = {
    entries,
    sortedEntries: [...entries].sort((a, b) => a.title.localeCompare(b.title)),
    bySlug: new Map(entries.map((e) => [e.slug, e])),
    worksheets,
    worksheetById: new Map(worksheets.map((w) => [w.id, w])),
    units,
    facetOptions,
    navItems: computeNavItems(units, facetOptions),
    searchIndex: computeSearchIndex(entries, worksheets),
  };
  return cache;
}

/**
 * Run every check and warm the module cache. Used by `pnpm validate:content`,
 * so the script's later reads are cache hits rather than a second full pass
 * over the filesystem.
 */
export function validateContent(): { entries: number; worksheets: number } {
  const { entries, worksheets } = load();
  return { entries: entries.length, worksheets: worksheets.length };
}

export function getAllEntries(): Entry[] {
  return load().sortedEntries;
}

export function getMolecules(): Entry[] {
  return getAllEntries().filter((e) => e.type === "molecule");
}

export function getConcepts(): Entry[] {
  return getAllEntries().filter((e) => e.type === "concept");
}

export function getCaseStudies(): Entry[] {
  return getAllEntries().filter((e) => e.type === "case-study");
}

export function getEntry(slug: string): Entry | undefined {
  return load().bySlug.get(slug);
}

export function getEntriesBySlugs(slugs: string[]): Entry[] {
  const { bySlug } = load();
  return slugs
    .map((s) => bySlug.get(s))
    .filter((e): e is Entry => e !== undefined);
}

export function getEntriesByUnit(unitId: string): Entry[] {
  return getAllEntries().filter((e) => e.unit === unitId);
}

export function getWorksheets(): Worksheet[] {
  return load().worksheets;
}

export function getWorksheet(id: string): Worksheet | undefined {
  return load().worksheetById.get(id);
}

export function getWorksheetsByIds(ids: string[]): Worksheet[] {
  const { worksheetById } = load();
  return ids
    .map((id) => worksheetById.get(id))
    .filter((w): w is Worksheet => w !== undefined);
}

/* ------------------------------------------------------------------ *
 * Taxonomy-driven views (units + facets)
 * ------------------------------------------------------------------ */

export type UnitSummary = {
  id: string;
  label: string;
  /** May be 0 — every unit in the taxonomy is listed. */
  count: number;
  href: string;
};

export type FacetOption = {
  id: string;
  label: string;
  count: number;
};

export type FacetKey =
  | "unit"
  | "category"
  | "moleculeType"
  | "functions"
  | "issue";

/** Count entries per unit id in a single pass over the library. */
function unitCounts(entries: Entry[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.unit, (counts.get(entry.unit) ?? 0) + 1);
  return counts;
}

/** Every unit in taxonomy order, with the number of entries assigned to it. */
function computeUnits(entries: Entry[]): UnitSummary[] {
  const counts = unitCounts(entries);
  return UNITS.map((unit) => ({
    id: unit.id,
    label: unit.label,
    count: counts.get(unit.id) ?? 0,
    href: `/units/${unit.id}/`,
  }));
}

export function getUnits(): UnitSummary[] {
  return load().units;
}

/** Taxonomy order, but only the values that at least one entry actually uses. */
function usedFacets(
  entries: Entry[],
  list: readonly TaxonomyItem[],
  select: (entry: Entry) => string[],
): FacetOption[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    for (const id of select(entry)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }

  return list
    .filter((item) => (counts.get(item.id) ?? 0) > 0)
    .map((item) => ({ id: item.id, label: item.label, count: counts.get(item.id) ?? 0 }));
}

/**
 * The values worth offering as a filter, per facet. Anything unused is dropped,
 * so a filter bar never shows a dead end.
 */
function computeFacetOptions(entries: Entry[]): Record<FacetKey, FacetOption[]> {
  return {
    unit: usedFacets(entries, UNITS, (e) => [e.unit]),
    category: usedFacets(entries, CATEGORIES, (e) => (e.category ? [e.category] : [])),
    moleculeType: usedFacets(entries, MOLECULE_TYPES, (e) =>
      e.moleculeType ? [e.moleculeType] : [],
    ),
    functions: usedFacets(entries, FUNCTIONS, (e) => e.functions),
    issue: usedFacets(entries, ISSUES, (e) => (e.issue ? [e.issue] : [])),
  };
}

export function getFacetOptions(): Record<FacetKey, FacetOption[]> {
  return load().facetOptions;
}

/** `labelOf` inside a loop is a linear scan; a Map keeps the build O(entries). */
function labelMap(list: readonly TaxonomyItem[]): Map<string, string> {
  return new Map(list.map((item) => [item.id, item.label]));
}

/** Flat search index handed to the client command palette at build time. */
function computeSearchIndex(entries: Entry[], worksheets: Worksheet[]): SearchDoc[] {
  const units = labelMap(UNITS);
  const categories = labelMap(CATEGORIES);
  const moleculeTypes = labelMap(MOLECULE_TYPES);
  const issues = labelMap(ISSUES);

  const entryDocs: SearchDoc[] = entries.map((e) => ({
    id: e.slug,
    kind: e.type,
    title: e.title,
    summary: e.summary,
    haystack: [
      e.title,
      ...e.aliases,
      ...e.tags,
      units.get(e.unit) ?? e.unit,
      e.category ? (categories.get(e.category) ?? e.category) : "",
      e.moleculeType ? (moleculeTypes.get(e.moleculeType) ?? e.moleculeType) : "",
      e.issue ? (issues.get(e.issue) ?? e.issue) : "",
      // Same reason as the browse-page haystack in `library-view.tsx`: a formula the
      // reader can see is a formula they must be able to search for.
      e.formula ?? "",
      e.summary,
    ]
      .join(" ")
      .toLowerCase(),
    href: e.href,
  }));

  const worksheetDocs: SearchDoc[] = worksheets.map((w) => ({
    id: w.id,
    kind: "worksheet",
    title: w.title,
    summary: w.description,
    haystack: [w.title, ...w.tags, w.description].join(" ").toLowerCase(),
    href: `/resources/practice/?worksheet=${w.id}`,
  }));

  return [...entryDocs, ...worksheetDocs];
}

export function getSearchIndex(): SearchDoc[] {
  return load().searchIndex;
}

/* ------------------------------------------------------------------ *
 * Sidebar navigation model
 * ------------------------------------------------------------------ */

export type NavItem = {
  id: string;
  label: string;
  /** Route that pre-filters the library. */
  href: string;
  count: number;
};

/** The sidebar's two browsable axes: topic units, then molecule types. */
function computeNavItems(
  units: UnitSummary[],
  facetOptions: Record<FacetKey, FacetOption[]>,
): { units: NavItem[]; moleculeTypes: NavItem[] } {
  const navUnits = units.map((unit) => ({
    id: unit.id,
    label: unit.label,
    href: unit.href,
    count: unit.count,
  }));

  const moleculeTypes = facetOptions.moleculeType.map((type) => ({
    id: type.id,
    label: type.label,
    href: `/molecules/?mtype=${encodeURIComponent(type.id)}`,
    count: type.count,
  }));

  return { units: navUnits, moleculeTypes };
}

export function getNavItems(): { units: NavItem[]; moleculeTypes: NavItem[] } {
  return load().navItems;
}
