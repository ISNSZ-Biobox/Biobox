import { z } from "zod";
import {
  CATEGORIES,
  FUNCTIONS,
  ISSUES,
  MOLECULE_TYPES,
  SUBTYPES,
  UNITS,
  ids,
  type TaxonomyItem,
} from "../../content/taxonomy";

/**
 * Frontmatter contract for every entry in `content/molecules`, `content/concepts`
 * and `content/case-studies`. This is the only part of the project the site owner
 * is expected to write by hand, so the messages below are written to be read by a
 * human at a terminal.
 *
 * Every closed vocabulary lives in `content/taxonomy.ts`; a typo such as
 * "Ecolgy" fails here rather than silently creating a messy filter value.
 */

/**
 * An enum over one taxonomy list whose error message names every allowed id, so
 * the terminal output is enough to fix the mistake without opening the schema.
 */
function taxonomyError(field: string, list: readonly TaxonomyItem[]) {
  const allowed = ids(list);
  const message = `\`${field}\` must be one of: ${allowed.join(
    ", ",
  )} (edit content/taxonomy.ts to add one).`;

  return (issue: { input?: unknown }) =>
    issue.input === undefined ? `\`${field}\` is required. ${message}` : message;
}

/**
 * An ISO `YYYY-MM-DD` date.
 *
 * Accepts a real `Date` as well as a string, because YAML parses an *unquoted* ISO date
 * into a `Date` — so `updated: 2026-05-01` and `updated: "2026-05-01"` must both work.
 * Normalising via `toISOString` is deliberate: it is UTC-stable, whereas local getters
 * shift the calendar day by one in negative-offset timezones.
 */
const isoDate = z
  .union([
    z.date(),
    z
      .string()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        "`updated` must be an ISO date, e.g. 2026-05-01.",
      ),
  ])
  .transform((value) =>
    value instanceof Date ? value.toISOString().slice(0, 10) : value,
  );

/** A single question/answer pair for flashcards. */
export const cardSchema = z.object({
  q: z.string().min(1, "`cards[].q` cannot be empty."),
  a: z.string().min(1, "`cards[].a` cannot be empty."),
});

const baseEntry = z.object({
  title: z
    .string()
    .min(1, "`title` cannot be empty.")
    .max(80, "`title` must be 80 characters or fewer."),
  summary: z
    .string()
    .min(1, "`summary` cannot be empty.")
    .max(
      180,
      "`summary` must be 180 characters or fewer — it is clamped to 2 lines on the card.",
    ),
  /** Which topic group the entry belongs to. Every entry has exactly one. */
  unit: z.enum(ids(UNITS), { error: taxonomyError("unit", UNITS) }),
  /** Field of biology. Applies to every entry type. */
  category: z
    .enum(ids(CATEGORIES), { error: taxonomyError("category", CATEGORIES) })
    .optional(),
  /** Biological roles; an entry may list several. */
  functions: z
    .array(z.enum(ids(FUNCTIONS), { error: taxonomyError("functions", FUNCTIONS) }))
    .default([]),
  /** Hero image, always a site path under `/images/`. */
  image: z
    .string()
    .regex(
      /^\/images\//,
      "`image` must be a site path starting with `/images/`, e.g. /images/molecule/atp/atp.png.",
    )
    .optional(),
  /** Optional recall questions. Nothing renders a card's answer next to its question. */
  cards: z.array(cardSchema).default([]),
  /** Hidden search keywords only — not a filter axis any more. */
  aliases: z.array(z.string().min(1)).default([]),
  tags: z.array(z.string().min(1)).default([]),
  related: z.array(z.string().min(1)).default([]),
  worksheets: z.array(z.string().min(1)).default([]),
  featured: z.boolean().default(false),
  updated: isoDate.optional(),
});

export const moleculeFrontmatter = baseEntry.extend({
  type: z.literal("molecule"),
  moleculeType: z.enum(ids(MOLECULE_TYPES), {
    error: taxonomyError("moleculeType", MOLECULE_TYPES),
  }),
  subtype: z
    .enum(ids(SUBTYPES), { error: taxonomyError("subtype", SUBTYPES) })
    .optional(),
  formula: z.string().min(1).optional().describe('e.g. "C10H16N5O13P3".'),
});

export const conceptFrontmatter = baseEntry.extend({
  type: z.literal("concept"),
});

export const caseStudyFrontmatter = baseEntry.extend({
  type: z.literal("case-study"),
  location: z.string().min(1).optional().describe('e.g. "Lake Erie, North America".'),
  organisms: z.array(z.string().min(1)).default([]),
  issue: z.enum(ids(ISSUES), { error: taxonomyError("issue", ISSUES) }),
});

export const entryFrontmatter = z.discriminatedUnion("type", [
  moleculeFrontmatter,
  conceptFrontmatter,
  caseStudyFrontmatter,
]);

export const worksheetSchema = z.object({
  id: z
    .string()
    .min(1)
    .regex(
      /^[a-z0-9-]+$/,
      "`id` must be lowercase kebab-case, e.g. respiration-practice.",
    ),
  title: z.string().min(1),
  description: z.string().min(1),
  file: z
    .string()
    .min(1)
    .regex(/^\//, "`file` must be an absolute site path starting with `/`."),
  tags: z.array(z.string().min(1)).default([]),
  source: z.string().min(1).optional(),
  answerKey: z
    .string()
    .regex(/^\//, "`answerKey` must be an absolute site path starting with `/`.")
    .optional(),
  updated: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "`updated` must be an ISO date, e.g. 2026-05-01.")
    .optional(),
});

export const worksheetManifestSchema = z.array(worksheetSchema);

export type Card = z.infer<typeof cardSchema>;
export type MoleculeFrontmatter = z.infer<typeof moleculeFrontmatter>;
export type ConceptFrontmatter = z.infer<typeof conceptFrontmatter>;
export type CaseStudyFrontmatter = z.infer<typeof caseStudyFrontmatter>;
export type EntryFrontmatter = z.infer<typeof entryFrontmatter>;
export type Worksheet = z.infer<typeof worksheetSchema>;
export type EntryType = "molecule" | "concept" | "case-study";
