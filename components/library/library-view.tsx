"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, Shuffle, SlidersHorizontal, Sprout, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/library/empty-state";
import { EntryGrid } from "@/components/library/entry-grid";
import { MoleculeDialog } from "@/components/library/molecule-dialog";
import type { LibraryEntry } from "@/components/library/entry-card";
import {
  CATEGORIES,
  FUNCTIONS,
  ISSUES,
  MOLECULE_TYPES,
  UNITS,
  type TaxonomyItem,
} from "@/content/taxonomy";
import { cn } from "@/lib/utils";
import type { EntryType, Worksheet } from "@/lib/content/types";

export type LibraryScope = "all" | "molecules" | "concepts" | "case-studies";

const SORT_OPTIONS = [
  { value: "az", label: "A–Z" },
  { value: "updated", label: "Recently updated" },
  { value: "shuffle", label: "Shuffle" },
] as const;

const TYPE_FILTERS: { value: EntryType | null; label: string }[] = [
  { value: null, label: "All" },
  { value: "concept", label: "Concepts" },
  { value: "molecule", label: "Molecules" },
  { value: "case-study", label: "Case studies" },
];

/**
 * Facets: URL param → taxonomy list → how to read the value(s) from an entry.
 * Values within one facet are OR-ed; different facets are AND-ed.
 */
const FACETS = [
  { param: "unit", label: "Unit", list: UNITS, read: (e: LibraryEntry) => [e.unit] },
  {
    param: "category",
    label: "Category",
    list: CATEGORIES,
    read: (e: LibraryEntry) => (e.category ? [e.category] : []),
  },
  {
    param: "mtype",
    label: "Molecule type",
    list: MOLECULE_TYPES,
    read: (e: LibraryEntry) => (e.moleculeType ? [e.moleculeType] : []),
  },
  { param: "fn", label: "Function", list: FUNCTIONS, read: (e: LibraryEntry) => e.functions },
  {
    param: "issue",
    label: "Issue",
    list: ISSUES,
    read: (e: LibraryEntry) => (e.issue ? [e.issue] : []),
  },
] as const satisfies readonly {
  param: string;
  label: string;
  list: readonly TaxonomyItem[];
  read: (e: LibraryEntry) => string[];
}[];

type FacetParam = (typeof FACETS)[number]["param"];
type ParamKey = "q" | "type" | "sort" | "seed" | "entry" | "tag" | FacetParam;
type ParamPatch = Partial<Record<ParamKey, string | null>>;

const SEARCH_DEBOUNCE_MS = 150;

function splitParam(value: string | null): string[] {
  return value ? value.split(",").filter(Boolean) : [];
}

/** Small deterministic PRNG so a shuffled order survives reloads and shared links. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(list: T[], seed: number): T[] {
  const rand = mulberry32(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const newSeed = () => String(Math.floor(Math.random() * 1e9));

/**
 * The browse brain. All state lives in the URL — `q`, `type`, the facet params
 * (comma-separated, e.g. `?unit=ecology,genetics&fn=energy`), `sort`, `seed`,
 * `entry` — so every view is shareable and the back button works.
 *
 * Must be rendered inside `<Suspense>` (it reads `useSearchParams()` under static export).
 */
export function LibraryView({
  scope,
  entries,
  worksheets,
}: {
  scope: LibraryScope;
  entries: LibraryEntry[];
  worksheets: Worksheet[];
  /** @deprecated kept for call-site compatibility; facets come from the taxonomy. */
  tags?: string[];
  /** @deprecated kept for call-site compatibility; facets come from the taxonomy. */
  categories?: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Legacy `?tag=x` links (before tags became hidden keywords) fall back to search.
  const legacyTag = searchParams.get("tag") ?? "";
  const q = searchParams.get("q") ?? legacyTag;
  const typeParam = searchParams.get("type");
  const sortParam = searchParams.get("sort");
  const sort = sortParam === "updated" || sortParam === "shuffle" ? sortParam : "az";
  const seed = Number(searchParams.get("seed")) || 1;
  const entrySlug = searchParams.get("entry")?.replace(/\/+$/, "") ?? null;

  const selected = useMemo(() => {
    const map = {} as Record<FacetParam, string[]>;
    for (const facet of FACETS) map[facet.param] = splitParam(searchParams.get(facet.param));
    return map;
  }, [searchParams]);

  const searchRef = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<number | undefined>(undefined);
  const writtenQuery = useRef(q);

  const patchParams = useCallback(
    (patch: ParamPatch, options?: { push?: boolean }) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === "") next.delete(key);
        else next.set(key, value);
      }
      const query = next.toString();
      const url = query ? `${pathname}?${query}` : pathname;
      if (options?.push) router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  useEffect(() => {
    const input = searchRef.current;
    if (!input || q === writtenQuery.current) return;
    writtenQuery.current = q;
    if (input.value !== q) input.value = q;
  }, [q]);

  useEffect(() => () => window.clearTimeout(searchTimer.current), []);

  const handleSearchChange = (value: string) => {
    window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      writtenQuery.current = value;
      patchParams({ q: value, tag: null });
    }, SEARCH_DEBOUNCE_MS);
  };

  const toggleFacet = (param: FacetParam, id: string) => {
    const current = selected[param];
    const next = current.includes(id) ? current.filter((v) => v !== id) : [...current, id];
    patchParams({ [param]: next.join(",") });
  };

  /* Facet options: only values used by the entries in this view, in taxonomy order. */
  const facetOptions = useMemo(
    () =>
      FACETS.map((facet) => {
        const counts = new Map<string, number>();
        for (const entry of entries) {
          for (const id of facet.read(entry)) counts.set(id, (counts.get(id) ?? 0) + 1);
        }
        const options = facet.list
          .filter((item) => counts.has(item.id))
          .map((item) => ({ ...item, count: counts.get(item.id) ?? 0 }));
        return { ...facet, options };
      }).filter((facet) => facet.options.length > 1 || selected[facet.param].length > 0),
    [entries, selected],
  );

  const labelFor = (param: FacetParam, id: string) =>
    FACETS.find((f) => f.param === param)?.list.find((i) => i.id === id)?.label ?? id;

  const haystacks = useMemo(
    () =>
      new Map(
        entries.map((entry) => [
          entry.slug,
          [
            entry.title,
            ...entry.aliases,
            ...entry.tags,
            ...FACETS.flatMap((f) => f.read(entry).map((id) => labelFor(f.param, id))),
            // The formula is a search target, not just a label: a reader who has just
            // read `C10H16N5O13P3` should be able to look it up. Matching is substring
            // and case-insensitive, so `c10h16` hits too. `?? ""` because an absent
            // optional field would otherwise join as the literal "undefined".
            entry.formula ?? "",
            entry.summary,
          ]
            .join(" ")
            .toLowerCase(),
        ]),
      ),
    [entries],
  );

  const terms = useMemo(() => q.toLowerCase().split(/\s+/).filter(Boolean), [q]);

  const showTypeFilter = scope === "all";
  const typeFilter =
    showTypeFilter && TYPE_FILTERS.some((t) => t.value === typeParam)
      ? (typeParam as EntryType)
      : null;

  const filtered = useMemo(
    () =>
      entries.filter((entry) => {
        if (typeFilter && entry.type !== typeFilter) return false;
        for (const facet of FACETS) {
          const want = selected[facet.param];
          if (want.length && !facet.read(entry).some((id) => want.includes(id))) return false;
        }
        if (terms.length) {
          const haystack = haystacks.get(entry.slug) ?? "";
          if (!terms.every((term) => haystack.includes(term))) return false;
        }
        return true;
      }),
    [entries, haystacks, selected, terms, typeFilter],
  );

  const visible = useMemo(() => {
    const list = [...filtered].sort((a, b) => a.title.localeCompare(b.title));
    if (sort === "updated") {
      list.sort(
        (a, b) =>
          (b.updated ?? "").localeCompare(a.updated ?? "") || a.title.localeCompare(b.title),
      );
    } else if (sort === "shuffle") {
      return shuffled(list, seed);
    }
    return list;
  }, [filtered, seed, sort]);

  const openEntry = useMemo(
    () =>
      entrySlug
        ? (entries.find((entry) => entry.slug === entrySlug && entry.type === "molecule") ?? null)
        : null,
    [entries, entrySlug],
  );

  const activeChips = FACETS.flatMap((facet) =>
    selected[facet.param].map((id) => ({ param: facet.param, id, label: labelFor(facet.param, id) })),
  );
  const activeFacetCount = activeChips.length;
  const hasFilters = Boolean(q.trim()) || Boolean(typeFilter) || activeFacetCount > 0;
  const empty = entries.length === 0;

  const clearFilters = useCallback(() => {
    const patch: ParamPatch = { q: null, tag: null, type: null };
    for (const facet of FACETS) patch[facet.param] = null;
    patchParams(patch);
  }, [patchParams]);

  const openMolecule = useCallback(
    (slug: string) => patchParams({ entry: slug }, { push: true }),
    [patchParams],
  );

  const handleDialogChange = useCallback(
    (open: boolean) => {
      if (!open) patchParams({ entry: null });
    },
    [patchParams],
  );

  const countLabel = empty
    ? "No entries yet"
    : hasFilters
      ? `Showing ${visible.length} of ${entries.length} entries`
      : `${entries.length} ${entries.length === 1 ? "entry" : "entries"}`;

  return (
    <>
      {/*
        Full-bleed sticky bar. Both the `top` offset and the horizontal bleed derive from the
        layout's variables — `--header-h` for the header height, `--page-px` for the gutter it
        has to cancel — so neither can drift out of step with `app/(app)/layout.tsx`.
      */}
      <div className="sticky top-[var(--header-h)] z-20 -mx-[var(--page-px)] border-b border-border bg-background/85 backdrop-blur">
        <div className="flex flex-col gap-2.5 px-[var(--page-px)] py-3">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                ref={searchRef}
                type="search"
                defaultValue={q}
                onChange={(event) => handleSearchChange(event.target.value)}
                placeholder="Search by name, alias or keyword…"
                aria-label="Search entries"
                className="pl-8"
              />
            </div>

            {/*
              P0-15 — below `lg` these controls scroll sideways on one line instead of wrapping.
              Wrapping produced three or four rows, and the bar is sticky, so on a phone it could
              eat close to a third of the viewport before any content appeared. A sideways row
              keeps the sticky area to two lines (search + controls) and keeps every control
              reachable; from `lg` up there is room, so it wraps normally and does not scroll.
            */}
            <div className="no-scrollbar -mx-[var(--page-px)] flex items-center gap-2 overflow-x-auto px-[var(--page-px)] lg:mx-0 lg:flex-wrap lg:overflow-x-visible lg:px-0">
              {showTypeFilter ? (
                <div
                  role="group"
                  aria-label="Entry type"
                  className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border p-0.5"
                >
                  {TYPE_FILTERS.map((option) => {
                    const active = typeFilter === option.value;
                    return (
                      <button
                        key={option.label}
                        type="button"
                        aria-pressed={active}
                        onClick={() => patchParams({ type: option.value })}
                        className={cn(
                          "rounded-[6px] px-2.5 py-1 text-sm whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                          active
                            ? "bg-primary/10 font-medium text-primary"
                            : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                        )}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {facetOptions.length > 0 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" aria-label="Filters">
                      <SlidersHorizontal className="size-3.5" aria-hidden />
                      Filters
                      {activeFacetCount > 0 ? (
                        <span className="tabular ml-0.5 rounded-full bg-primary px-1.5 text-micro leading-4 text-primary-foreground">
                          {activeFacetCount}
                        </span>
                      ) : null}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="max-h-[70vh] w-60 overflow-y-auto">
                    {facetOptions.map((facet, index) => (
                      <div key={facet.param}>
                        {index > 0 ? <DropdownMenuSeparator /> : null}
                        <DropdownMenuLabel className="text-xs text-muted-foreground">
                          {facet.label}
                        </DropdownMenuLabel>
                        {facet.options.map((option) => (
                          <DropdownMenuCheckboxItem
                            key={option.id}
                            checked={selected[facet.param].includes(option.id)}
                            // Keep the menu open so several values can be ticked in a row.
                            onSelect={(event) => event.preventDefault()}
                            onCheckedChange={() => toggleFacet(facet.param, option.id)}
                          >
                            <span className="flex-1">{option.label}</span>
                            <span className="tabular text-xs text-muted-foreground">
                              {option.count}
                            </span>
                          </DropdownMenuCheckboxItem>
                        ))}
                      </div>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}

              <Select
                value={sort}
                onValueChange={(value) =>
                  patchParams({
                    sort: value === "az" ? null : value,
                    seed: value === "shuffle" ? newSeed() : null,
                  })
                }
              >
                <SelectTrigger size="sm" aria-label="Sort entries" className="w-[150px] shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {sort === "shuffle" ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => patchParams({ seed: newSeed() })}
                  aria-label="Shuffle again"
                >
                  <Shuffle className="size-3.5" aria-hidden />
                  Reshuffle
                </Button>
              ) : null}
            </div>
          </div>

          {activeChips.length > 0 ? (
            <ul className="no-scrollbar flex items-center gap-1.5 overflow-x-auto lg:flex-wrap lg:overflow-x-visible" aria-label="Active filters">
              {activeChips.map((chip) => (
                <li key={`${chip.param}:${chip.id}`}>
                  <button
                    type="button"
                    onClick={() => toggleFacet(chip.param, chip.id)}
                    aria-label={`Remove filter ${chip.label}`}
                    className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-primary/30 bg-primary/10 pr-1.5 pl-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                  >
                    {chip.label}
                    <X className="size-3" aria-hidden />
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="h-6 shrink-0 rounded-full px-2 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                >
                  Clear all
                </button>
              </li>
            </ul>
          ) : null}
        </div>
      </div>

      <div className="py-5">
        <div className="flex items-center justify-between gap-2">
          <p className="tabular text-sm text-muted-foreground" aria-live="polite">
            {countLabel}
          </p>
          {hasFilters && activeChips.length === 0 ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="size-3.5" aria-hidden />
              Clear
            </Button>
          ) : null}
        </div>

        <div className="mt-4">
          {empty ? (
            <EmptyState
              icon={Sprout}
              title="Nothing here yet"
              message="No entries in this view yet. Try the full library, or start with flashcards."
            />
          ) : visible.length === 0 ? (
            <EmptyState
              title="No matching entries"
              message="Nothing matches the current search and filters. Try a shorter search term or remove a filter."
              onClear={clearFilters}
            />
          ) : (
            <EntryGrid entries={visible} onOpen={openMolecule} />
          )}
        </div>
      </div>

      <MoleculeDialog entry={openEntry} worksheets={worksheets} onOpenChange={handleDialogChange} />
    </>
  );
}
