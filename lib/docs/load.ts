import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import { DOCS_HOME_SLUG, DOCS_NAV, DOCS_ORDER } from "../../content/docs/nav";
import { docFrontmatter } from "./schema";
import type { DocNavItem, DocNavLeaf, DocsNav, DocPage } from "./types";

/**
 * Loader for `content/docs`.
 *
 * Deliberately separate from `lib/content/load.ts`: documentation is prose with
 * a title, and none of the entry machinery (taxonomy, facets, integrity checks
 * across `related` and `worksheets`, the search index) applies to it. What the
 * two share is the shape of the contract — files validated against a schema that
 * fails loudly, and a memoised module-scope cache so a static build reads the
 * filesystem once.
 *
 * The nav in `content/docs/nav.ts` decides structure and order; this module
 * joins it against the files, and the two must agree in both directions.
 *
 * There is one level of grouping, so there is no recursion here: the sidebar's
 * shape is the shape of `DOCS_NAV`.
 */

const DOCS_ROOT = path.join(process.cwd(), "content", "docs");

/** Where a page's file lives, always relative to the repo root. */
export function docFilePath(slug: string): string {
  return `content/docs/${slug}.mdx`;
}

/* ------------------------------------------------------------------ *\
 * Validation
 * ------------------------------------------------------------------ */

export class DocsError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(
      `Docs validation failed with ${problems.length} problem${
        problems.length === 1 ? "" : "s"
      }:\n\n${problems.map((p) => `  • ${p}`).join("\n\n")}\n`,
    );
    this.name = "DocsError";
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

/* ------------------------------------------------------------------ *\
 * Hrefs
 * ------------------------------------------------------------------ */

/**
 * The home page is served at `/docs/`, not `/docs/introduction/`, so there is
 * exactly one URL per page. `app/docs/[slug]/page.tsx` excludes the home slug
 * for the same reason.
 */
export function docHref(slug: string): string {
  return slug === DOCS_HOME_SLUG ? "/docs/" : `/docs/${slug}/`;
}

/* ------------------------------------------------------------------ *\
 * Raw loading
 * ------------------------------------------------------------------ */

function listDocFiles(): string[] {
  if (!fs.existsSync(DOCS_ROOT)) return [];
  return fs
    .readdirSync(DOCS_ROOT)
    .filter((file) => file.endsWith(".mdx") || file.endsWith(".md"))
    .sort();
}

type RawDoc = {
  title: string;
  summary: string;
  updated?: string;
  body: string;
};

function loadDocFile(file: string): RawDoc {
  const full = path.join(DOCS_ROOT, file);
  const slug = file.replace(/\.mdx?$/, "");
  const rel = docFilePath(slug);
  const source = fs.readFileSync(full, "utf8");
  const { data, content } = matter(source);

  const parsed = docFrontmatter.safeParse(data);
  if (!parsed.success) {
    throw new DocsError(formatZodIssues(rel, parsed.error));
  }

  const body = content.trim();
  if (!body) {
    throw new DocsError([
      `${rel}\n      body: page has no MDX body. Add at least one <Section name="…"> block — an empty page is a dead end in the sidebar.`,
    ]);
  }

  return {
    title: parsed.data.title,
    summary: parsed.data.summary,
    updated: parsed.data.updated,
    body,
  };
}

/* ------------------------------------------------------------------ *\
 * Joining the nav against the files
 *
 * One pass over the groups does the joining and the checking together, so every
 * mismatch is reported in the same run.
 * ------------------------------------------------------------------ */

type BuildContext = {
  raw: Map<string, RawDoc>;
  bySlug: Map<string, DocPage>;
  problems: string[];
  seenSlugs: Set<string>;
  seenIds: Set<string>;
  listed: Set<string>;
};

function buildNav(ctx: BuildContext): DocsNav {
  const nav: DocsNav = [];

  for (const group of DOCS_NAV) {
    const where = `content/docs/nav.ts\n      group "${group.id}"`;

    if (!group.id.trim()) {
      ctx.problems.push(`${where}\n      id: a group needs a non-empty id.`);
    } else if (ctx.seenIds.has(group.id)) {
      ctx.problems.push(
        `${where}: this id is used by another group — ids must be unique so a group can be addressed.`,
      );
    }
    ctx.seenIds.add(group.id);

    if (!group.label.trim()) {
      ctx.problems.push(`${where}\n      label: a group needs a non-empty label.`);
    }

    if (!group.children.length) {
      ctx.problems.push(
        `${where}: has no pages — an empty group renders as a row that expands to nothing.`,
      );
      continue;
    }

    const children: DocNavLeaf[] = [];

    for (const slug of group.children) {
      const rel = docFilePath(slug);

      if (ctx.seenSlugs.has(slug)) {
        ctx.problems.push(
          `content/docs/nav.ts\n      "${slug}" is listed more than once — it would appear twice in the sidebar.`,
        );
        continue;
      }
      ctx.seenSlugs.add(slug);
      ctx.listed.add(slug);

      const doc = ctx.raw.get(slug);
      if (!doc) {
        ctx.problems.push(
          `content/docs/nav.ts\n      "${slug}": no ${rel} exists. Add the file or remove the slug.`,
        );
        continue;
      }

      const item: DocNavItem = {
        slug,
        title: doc.title,
        summary: doc.summary,
        href: docHref(slug),
      };

      ctx.bySlug.set(slug, { ...item, updated: doc.updated, body: doc.body });
      children.push({ kind: "page", ...item });
    }

    if (children.length) {
      nav.push({ kind: "branch", id: group.id, label: group.label, children });
    }
  }

  return nav;
}

function checkAllFilesListed(fileSlugs: string[], listed: Set<string>): string[] {
  const problems: string[] = [];
  for (const slug of fileSlugs) {
    if (!listed.has(slug)) {
      problems.push(
        `${docFilePath(slug)}\n      nav: not listed in content/docs/nav.ts. Add it to a group (and to the position you want) — otherwise it is unreachable from the sidebar.`,
      );
    }
  }
  return problems;
}

/* ------------------------------------------------------------------ *\
 * Public API — memoised at module scope, like lib/content/load.ts
 * ------------------------------------------------------------------ */

type DocsCache = {
  /** In reading order (the order of DOCS_ORDER). */
  pages: DocPage[];
  bySlug: Map<string, DocPage>;
  nav: DocsNav;
  order: string[];
};

let cache: DocsCache | null = null;

function load(): DocsCache {
  if (cache) return cache;

  const files = listDocFiles();
  const raw = new Map(
    files.map((file) => [file.replace(/\.mdx?$/, ""), loadDocFile(file)] as const),
  );

  const ctx: BuildContext = {
    raw,
    bySlug: new Map(),
    problems: [],
    seenSlugs: new Set(),
    seenIds: new Set(),
    listed: new Set(),
  };

  const nav = buildNav(ctx);
  const problems = [...ctx.problems, ...checkAllFilesListed([...raw.keys()], ctx.listed)];
  if (problems.length) throw new DocsError(problems);

  const order = [...DOCS_ORDER];

  cache = {
    pages: order.map((slug) => {
      const page = ctx.bySlug.get(slug);
      if (!page) {
        // Every slug in DOCS_ORDER was visited above, so anything missing here
        // would already have been reported.
        throw new DocsError([
          `content/docs/nav.ts\n      "${slug}": unresolved after loading — this is a bug in lib/docs/load.ts.`,
        ]);
      }
      return page;
    }),
    bySlug: ctx.bySlug,
    nav,
    order,
  };

  return cache;
}

/**
 * Run every docs check and warm the module cache. Used by
 * `pnpm validate:content`, so the script's later reads are cache hits.
 */
export function validateDocs(): { pages: number } {
  return { pages: load().pages.length };
}

/** The sidebar nav: groups in order, with each page's title from frontmatter. */
export function getDocsNav(): DocsNav {
  return load().nav;
}

/** Every page in reading order. */
export function getAllDocs(): DocPage[] {
  return load().pages;
}

export function getDoc(slug: string): DocPage | undefined {
  return load().bySlug.get(slug);
}

/** The page served at `/docs/`. */
export function getDocsHome(): DocPage | undefined {
  return getDoc(DOCS_HOME_SLUG);
}

/**
 * The pages either side of `slug` in the reading order, for the prev/next footer.
 *
 * Walks the flattened order rather than the groups, so "next" crosses out of a
 * group into the following one — which is what a reader following the docs front
 * to back expects. `undefined` at the ends of the sequence.
 */
export function getDocNeighbours(slug: string): {
  prev?: DocNavItem;
  next?: DocNavItem;
} {
  const { pages, order } = load();
  const index = order.indexOf(slug);
  if (index === -1) return {};

  const at = (position: number): DocNavItem | undefined => {
    const target = order[position];
    if (target === undefined) return undefined;
    return pages.find((page) => page.slug === target);
  };

  return { prev: at(index - 1), next: at(index + 1) };
}
