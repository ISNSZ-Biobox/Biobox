import { slugifyHeading } from "./slug";

export type Heading = { id: string; text: string; depth: 2 | 3 };

/** `<Section name="Key terms">` — the required-section marker in a body. */
const SECTION_OPEN = /<Section\s+name=["']([^"']+)["']/;

/**
 * Pull the on-page headings out of a raw MDX body.
 *
 * Two sources: `##` / `###` Markdown headings (which `rehype-slug` stamps with an
 * id) and `<Section name="…">` blocks (whose `id` is stamped by the `Section`
 * component using the same slugger — see `lib/slug.ts`). Both are collected in
 * body order so the table of contents matches the rendered page.
 *
 * Shared by the entry view (`components/library/entry-detail.tsx`) and the docs
 * view (`components/docs/doc-page.tsx`), which is the only reason it is not a
 * local helper: the two tables of contents must agree about which ids exist.
 */
export function extractHeadings(body: string): Heading[] {
  const headings: Heading[] = [];
  const used = new Map<string, number>();

  const push = (text: string, depth: 2 | 3) => {
    const slug = slugifyHeading(text);
    const seen = used.get(slug) ?? 0;
    used.set(slug, seen + 1);
    headings.push({
      id: seen === 0 ? slug : `${slug}-${seen}`,
      text,
      depth,
    });
  };

  for (const line of body.split("\n")) {
    const section = SECTION_OPEN.exec(line);
    if (section) {
      const text = section[1].trim();
      if (text) push(text, 2);
      continue;
    }

    const match = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;

    const text = match[2]
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // links -> their label
      .replace(/[*_`~]/g, "")
      .trim();
    if (!text) continue;

    push(text, match[1].length === 2 ? 2 : 3);
  }

  return headings;
}
