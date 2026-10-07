import type { DocNavBranch, DocNavLeaf, DocsNav } from "./types";

/**
 * Pure helpers over the docs nav.
 *
 * Deliberately free of `node:fs` (unlike `lib/docs/load.ts`) so the client
 * sidebar and the client header can import it: both need to answer "which group
 * am I in?" from the nav the server passed down.
 *
 * Every function here works on a single level of groups, because that is the
 * shape the sidebar has: no helper recurses into a nested group, since a group's
 * children are pages.
 */

/**
 * `/docs/quickstart/` and `/docs/quickstart` are the same page — the site sets
 * `trailingSlash: true`, so `usePathname()` and a stored `href` disagree about
 * the final slash.
 *
 * Every comparison in this module normalises both sides. That is not tidiness:
 * comparing raw strings silently broke the header's section label for every
 * page, because `usePathname()` drops the slash the `href` keeps.
 */
export function normalizePath(path: string): string {
  return path.replace(/\/+$/, "") || "/";
}

/** Do these two routes address the same page? */
export function samePath(a: string, b: string): boolean {
  return normalizePath(a) === normalizePath(b);
}

/**
 * The group that owns `href`, and the page itself.
 *
 * `undefined` when nothing matches — an unknown URL is not an error here, the
 * 404 route owns that.
 */
export function findTrail(
  nav: DocsNav,
  href: string,
): { branch: DocNavBranch; page: DocNavLeaf } | undefined {
  for (const branch of nav) {
    const page = branch.children.find((child) => samePath(child.href, href));
    if (page) return { branch, page };
  }
  return undefined;
}

/**
 * Keep only what matches `needle`, dropping empty groups.
 *
 * A group whose own label matches keeps all of its pages — typing "study" should
 * reveal the group, not just the word. A page matches on its title and summary,
 * so a search for a phrase the page describes still finds it.
 */
export function filterTree(nav: DocsNav, needle: string): DocsNav {
  const term = needle.trim().toLowerCase();
  if (!term) return nav;

  const result: DocsNav = [];

  for (const branch of nav) {
    if (branch.label.toLowerCase().includes(term)) {
      result.push(branch);
      continue;
    }

    const children = branch.children.filter((page) =>
      `${page.title} ${page.summary}`.toLowerCase().includes(term),
    );

    if (children.length) result.push({ ...branch, children });
  }

  return result;
}
