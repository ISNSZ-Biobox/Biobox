/**
 * Heading slugger mirroring github-slugger 2 — the library behind rehype-slug,
 * which is what actually stamps the ids into the rendered HTML: lowercase, drop
 * punctuation (keeping `_`), then one hyphen per whitespace character.
 *
 * Note there is deliberately no collapsing of repeated hyphens: upstream
 * "ATP & ADP" becomes `atp--adp`. Verified against github-slugger 2.0.0 for every
 * `##`/`###` heading in content/, so the table of contents always resolves.
 *
 * Shared by `components/mdx/section.tsx` (which stamps the id on a
 * `<Section name="…">` heading) and `components/library/entry-detail.tsx`
 * (which builds the on-page table of contents), so the two can never drift.
 */
export function slugifyHeading(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");
  return base || "section";
}
