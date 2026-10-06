import Link from "next/link";
import { cn } from "@/lib/utils";
import { BookmarkButton } from "@/components/progress/bookmark-button";
import { EntryTypeBadge, FormulaBadge } from "@/components/library/entry-badges";
import { CATEGORIES, ISSUES, MOLECULE_TYPES, UNITS, labelOf } from "@/content/taxonomy";
import type { Entry, EntryType } from "@/lib/content/types";

/**
 * The subset of an entry a card/grid/dialog actually needs.
 *
 * `body` (raw MDX) is stripped and `related` is resolved to link data so the
 * browse routes can hand whole libraries to a client component without shipping
 * every entry's MDX source over the wire.
 */
export type RelatedLink = {
  slug: string;
  title: string;
  href: string;
  type: EntryType;
};

export type LibraryEntry = Omit<Entry, "body" | "related" | "featured"> & {
  related: RelatedLink[];
};

/**
 * Strip entries down to their card shape and resolve `related` slugs into links
 * against `index` (pass every entry so a molecule can relate to a concept).
 */
export function toLibraryEntries(
  entries: Entry[],
  index: Entry[] = entries,
): LibraryEntry[] {
  const bySlug = new Map(index.map((e) => [e.slug, e]));

  return entries.map((entry) => ({
    slug: entry.slug,
    type: entry.type,
    title: entry.title,
    summary: entry.summary,
    unit: entry.unit,
    category: entry.category,
    functions: entry.functions,
    image: entry.image,
    cards: entry.cards,
    moleculeType: entry.moleculeType,
    subtype: entry.subtype,
    formula: entry.formula,
    location: entry.location,
    organisms: entry.organisms,
    issue: entry.issue,
    aliases: entry.aliases,
    tags: entry.tags,
    worksheets: entry.worksheets,
    updated: entry.updated,
    href: entry.href,
    related: entry.related
      .map((slug) => bySlug.get(slug))
      .filter((e): e is Entry => e !== undefined)
      .map((e) => ({ slug: e.slug, title: e.title, href: e.href, type: e.type })),
  }));
}

const TITLE_CLASS =
  "inline-block rounded-sm text-left text-prose font-semibold leading-snug tracking-tight transition-colors group-hover/card:text-primary focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none after:absolute after:inset-0 after:content-['']";

/**
 * One library card: type badge, one unit label, optional formula/thumbnail,
 * title, 2-line summary, bookmark. Tags are search keywords only and never shown.
 *
 * Accessibility: a molecule card's title is a real `<button>` (opens the dialog), the
 * others are `<Link>`s. The title's `::after` stretches over the card so the whole
 * card is clickable while the bookmark (z-10) stays its own control.
 */
export function EntryCard({
  entry,
  onOpen,
}: {
  entry: LibraryEntry;
  /** Molecule cards open the URL-driven dialog; without it they fall back to the full page. */
  onOpen?: (slug: string) => void;
}) {
  const opensDialog = entry.type === "molecule" && onOpen !== undefined;
  const unit = labelOf(UNITS, entry.unit);
  const rawDetail =
    entry.type === "molecule"
      ? labelOf(MOLECULE_TYPES, entry.moleculeType)
      : entry.type === "case-study"
        ? labelOf(ISSUES, entry.issue)
        : labelOf(CATEGORIES, entry.category);
  // Don't repeat the unit (e.g. unit "Cell Biology" + category "Cell biology").
  const detail = rawDetail?.toLowerCase() === unit?.toLowerCase() ? undefined : rawDetail;

  return (
    <article
      className={cn(
        "group/card relative flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card",
        "transition-[border-color,box-shadow] duration-150 hover:border-primary/40 hover:shadow-sm focus-within:border-primary/40",
      )}
    >
      {entry.image ? (
        /*
          A3 — `width`/`height` give the browser the intrinsic 16:9 box, so the card height is
          reserved before the bytes arrive. `loading="lazy"` keeps below-fold cards cheap; the
          image is decorative here (the title sits right below it), hence the empty `alt`.
        */
        // eslint-disable-next-line @next/next/no-img-element -- static export, no image optimizer
        <img
          src={entry.image}
          alt=""
          loading="lazy"
          width={1600}
          height={900}
          className="aspect-[16/9] w-full border-b border-border object-cover"
        />
      ) : null}

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center gap-2">
          <EntryTypeBadge type={entry.type} />
          {unit ? (
            <span className="truncate text-xs font-medium text-muted-foreground">{unit}</span>
          ) : null}
        </div>

        {/*
          P2-1 — the title was a `<button>` opening a dialog for molecules and a `<Link>` to a
          page for everything else, while both cards looked identical: the same click gave two
          different results for no visible reason. The title is now always the page link, and the
          dialog is an explicit secondary action below, so what a click does is predictable
          (decision P2-1, option A).

          The `?entry=` deep link still works — `onOpen` still writes it — it is just no longer
          produced by the default click.
        */}
        <h2 className="mt-3 text-pretty">
          <Link href={entry.href} className={TITLE_CLASS}>
            {entry.title}
          </Link>
        </h2>

        <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{entry.summary}</p>

        <div className="mt-auto flex items-center justify-between gap-2 pt-4">
          <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            {entry.formula ? <FormulaBadge formula={entry.formula} /> : null}
            {detail ? <span className="truncate">{detail}</span> : null}
          </span>
          <span className="relative z-10 flex items-center gap-1">
            {/*
              The dialog is now opt-in (P2-1). `z-10` sits both actions above the title's stretched
              `::after`, so clicking either does not fall through to the card link.
            */}
            {opensDialog ? (
              <button
                type="button"
                onClick={() => onOpen(entry.slug)}
                aria-label={`Quick look at ${entry.title}`}
                className="inline-flex h-6 items-center rounded-[5px] px-1.5 text-micro font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                Quick look
              </button>
            ) : null}
            <BookmarkButton slug={entry.slug} />
          </span>
        </div>
      </div>
    </article>
  );
}
