/**
 * The docs model.
 *
 * Three shapes on purpose:
 *
 * - `DocNavLeaf` / `DocNavBranch` form the sidebar. Both are plain serialisable
 *   objects, so the server can hand the nav to the client sidebar as props
 *   without any page body crossing the boundary. A branch's children are leaves
 *   only — see the one-level rule in `content/docs/nav.ts`.
 * - `DocPage` is a leaf plus the MDX body, and is only ever read on the server.
 */

/** One page, as the sidebar and the header need it. Serialisable. */
export type DocNavItem = {
  /** Filename without extension — also the URL segment. */
  slug: string;
  title: string;
  summary: string;
  /** `/docs/` for the home page, `/docs/<slug>/` otherwise. */
  href: string;
};

/** A leaf row: one page. */
export type DocNavLeaf = DocNavItem & { kind: "page" };

/**
 * A collapsible group. Its own label is a heading, never a link, so a group can
 * organise pages without needing a page of its own.
 *
 * `children` is `DocNavLeaf[]` and not a union with `DocNavBranch`: a group
 * holds pages, so a page has exactly one collapsible parent and the sidebar can
 * never nest twice.
 */
export type DocNavBranch = {
  kind: "branch";
  id: string;
  label: string;
  children: DocNavLeaf[];
};

/** The whole sidebar: the top-level groups, in order. */
export type DocsNav = DocNavBranch[];

/** A full page: its navigation row plus the MDX body it renders. */
export type DocPage = DocNavItem & {
  updated?: string;
  /** Raw MDX body, rendered by `MDXContent`. */
  body: string;
};
