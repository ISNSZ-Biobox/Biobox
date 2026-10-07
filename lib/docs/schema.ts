import { z } from "zod";

/**
 * Frontmatter contract for the documentation pages in `content/docs`.
 *
 * Deliberately much smaller than the entry schema in `lib/content/schema.ts`:
 * a docs page has no taxonomy, no cards and no worksheet links. It is prose
 * with a title, so the only things worth validating are the two strings the
 * navigation shows and the date it was last touched.
 *
 * As with the entry schema, the messages are written to be read at a terminal.
 */
export const docFrontmatter = z.object({
  title: z
    .string()
    .min(1, "`title` cannot be empty.")
    .max(80, "`title` must be 80 characters or fewer — it is a sidebar row."),
  summary: z
    .string()
    .min(1, "`summary` cannot be empty.")
    .max(
      240,
      "`summary` must be 240 characters or fewer — it is one or two sentences under the heading.",
    ),
  /**
   * ISO `YYYY-MM-DD`.
   *
   * Accepts a real `Date` as well as a string, because YAML parses an *unquoted*
   * ISO date into a `Date` — so `updated: 2026-05-01` and `updated: "2026-05-01"`
   * must both work. Normalising through `toISOString` keeps it UTC-stable, whereas
   * the local getters would shift the calendar day in negative-offset timezones.
   */
  updated: z
    .union([
      z.date(),
      z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "`updated` must be an ISO date, e.g. 2026-05-01."),
    ])
    .transform((value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value))
    .optional(),
});

export type DocFrontmatter = z.infer<typeof docFrontmatter>;
