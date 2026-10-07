/**
 * The documentation sidebar: grouped pages, with exactly one collapsible level.
 *
 * This is the ONE file to edit when a docs page is added, renamed or moved.
 * `lib/docs/load.ts` reads this structure and joins it against the `.mdx` files
 * in `content/docs/`, and a mismatch in either direction is a fatal error rather
 * than a page that silently never appears.
 *
 * ## Shape
 *
 * A group is `{ id, label, children }`, and **`children` is a list of page
 * slugs — never another group.** A page therefore has exactly one collapsible
 * parent in the sidebar: its group. Nothing is ever nested two levels deep.
 *
 * That is enforced by the type rather than by a convention: `children` is
 * `readonly DocNavLeaf[]`, so a nested group is a compile error and the
 * `satisfies` below catches it before anything renders.
 *
 * ```ts
 * { id: "guides", label: "Guides", children: ["intro", "quickstart"] }
 * ```
 *
 * Titles and summaries always come from a page's own frontmatter — this file
 * only decides structure, order and grouping, so nothing is written twice.
 *
 * A page's slug is its filename and its URL: `quickstart` →
 * `content/docs/quickstart.mdx` → `/docs/quickstart/`.
 */

/** A page slug — the name of a file in `content/docs/`. */
export type DocNavLeaf = string;

/**
 * A collapsible group. Its children are pages only: groups do not nest, so the
 * sidebar never shows a page under more than one collapsible parent.
 */
export type DocNavBranch = {
  /** Anchor id for the group; must be unique. */
  id: string;
  /** The row label, shown in the sidebar and in the header. */
  label: string;
  /** Page slugs in reading order. Every slug needs a matching file. */
  children: readonly DocNavLeaf[];
};

/**
 * The page served at `/docs/` itself. It is excluded from `[slug]` routing so
 * `/docs/introduction/` cannot exist as a second URL for the same content.
 */
export const DOCS_HOME_SLUG = "introduction";

export const DOCS_NAV = [
  {
    id: "get-started",
    label: "Get started",
    children: ["introduction", "quickstart"],
  },
  {
    id: "study-tools",
    label: "Study tools",
    children: ["browse-the-library", "flashcards", "worksheets"],
  },
  {
    id: "reference",
    label: "Reference",
    children: ["glossary", "content-format"],
  },
  {
    id: "about",
    label: "About",
    children: ["exam-technique"],
  },
] as const satisfies readonly DocNavBranch[];

/** Page slugs in reading order — the sequence the prev/next footer walks. */
export const DOCS_ORDER: readonly string[] = DOCS_NAV.flatMap((group) => group.children);
