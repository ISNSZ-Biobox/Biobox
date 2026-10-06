# functiondoc — Architecture, Design & Operations

The engineering reference for **Biobox**: how it is built, why it is built
that way, how it looks, and how to run and maintain it.

- **Audience:** whoever maintains this project next (most likely you, in six months).
- **Companion documents:** `README.md` (short getting-started), `CONTRIBUTING.md` (the
  content-writing workflow for non-developers), `content/AI_PROMPT.md` (the ready-to-paste
  AI drafting prompt), `.pi/plan/bio-review-library-shadcn-ui-static-site-molecules-concepts-pdf-20261006-1200.md`
  (the original approved design decisions and interview log).
- **Status:** implemented and verified. Every claim marked *verified* below was checked by
  running it; claims that were not are marked explicitly.

---

## 1. System overview

A **static, local-first biology reference site**. Three browsable libraries — **Molecules**,
**Concepts** and **Case studies** — plus a union **All** view, a **PDF worksheet** repository
with an in-app viewer, and local bookmark / flashcard tracking.

There is **no backend**. No accounts, no database, no API routes, no server runtime. The
build emits plain HTML/CSS/JS, and all persistence lives in the browser's `localStorage`.

### Scale at a glance

| Metric | Value |
| --- | --- |
| Static pages generated | 37 (build output), of which **35 `index.html` route pages** plus `404.html` and `icon.svg` |
| Seed content | 14 entries (8 molecules, 5 concepts, 1 case study), 3 worksheets |
| Dependencies | 18 runtime, 9 dev |
| Design tokens | 35 CSS custom properties in `:root`, 34 in `.dark` |
| Exported bundle | ~16 MB total, of which ~2.0 MB is `_next` JS/CSS (≈1.8 MB) |
| pdf.js runtime assets | ~4 MB (`pdf.worker.min.mjs` ≈2.1 MB, `standard_fonts` ≈1 MB, `wasm` ≈1 MB) |

---

## 2. Architecture

### 2.1 Stack

| Layer | Choice | Version |
| --- | --- | --- |
| Framework | Next.js, App Router | 16.3.8 |
| UI runtime | React | 19.2.8 |
| Language | TypeScript (strict) | 5.9.x |
| Styling | Tailwind CSS, CSS-first config | 4.3.x |
| Components | shadcn/ui, `radix-nova` preset, Radix primitives, Lucide icons | shadcn CLI 4.x |
| Content | MDX + YAML frontmatter, `gray-matter`, `next-mdx-remote/rsc`, `remark-gfm`, `rehype-slug` | — |
| Validation | Zod | 4.6.x |
| Theming | `next-themes`, class strategy | 0.4.x |
| PDF | `react-pdf` (which pins `pdfjs-dist`) | 11.0.0 |
| Scripts | `tsx` | 4.23.x |
| Package manager | pnpm | 11.1.1 |

### 2.2 The static-export constraint, and what it forces

`next.config.ts`:

```ts
output: "export",        // emit static HTML into out/, no server
trailingSlash: true,     // every route is a directory with an index.html
images: { unoptimized: true },  // no Next image server exists
```

This single decision cascades through the whole codebase. **Consequences you must respect
when adding features:**

1. **No server actions, API routes, middleware, or `next/headers`.** Nothing may run on a
   server at request time.
2. **Every dynamic route needs `generateStaticParams()`.** If a parameter is not
   enumerated at build time, the route simply does not exist in `out/`. `/molecules/[slug]`,
   `/concepts/[slug]`, `/case-studies/[slug]` and `/units/[unit]` all do this.
3. **A page must never read the `searchParams` prop.** In static export that makes the
   route dynamic and fails the build. All query-string handling is client-side via
   `useSearchParams()` inside a client component wrapped in `<Suspense>`.
4. **Every internal `href` must end with `/`** before any query string — e.g.
   `/all/`, `/molecules/atp/`, `/resources/practice/?worksheet=atp`. Entry `href` values
   produced by the content loader already satisfy this.
5. **`?entry=` style state is the substitute for server routing.** Deep-linkable UI state
   is carried in the query string and reconciled on the client.

### 2.3 Module map

```
app/
  layout.tsx                 root layout: fonts, metadata, ThemeProvider, TooltipProvider, Toaster
  globals.css                the entire design system (Tailwind v4 @theme + token definitions)
  icon.svg                   favicon (replace this file to change the browser-tab icon)
  not-found.tsx              404 — deliberately outside the app shell
  (app)/                     route group: everything rendered inside the sidebar shell
    layout.tsx               SidebarProvider + AppSidebar + SiteHeader + <main>
    page.tsx                 home: search, review-action tiles, unit grid, recently viewed
    all/page.tsx             union browse view
    concepts/page.tsx        concept browse view
    concepts/[slug]/page.tsx   full concept page (renders MDX)
    molecules/page.tsx       molecule browse view
    molecules/[slug]/page.tsx  full molecule page (also the popup's fallback target)
    case-studies/page.tsx    case-study browse view
    case-studies/[slug]/page.tsx  full case-study page (renders MDX)
    units/page.tsx           unit index
    units/[unit]/page.tsx    one unit's entries (reuses LibraryView) + flashcards link
    flashcards/page.tsx      deck builder; the session is a client component
    bookmarks/page.tsx       locally bookmarked entries
    resources/page.tsx       Books, Practice, Articles lists
    resources/practice/page.tsx  worksheet library + viewer
    support/page.tsx         Contact (CONTACT_EMAIL placeholder)
    support/faq/page.tsx     accordion FAQ
    support/practice/page.tsx  legacy URL — client redirect to /resources/practice/

components/
  ui/                        shadcn primitives (generated — see §5.2)
  app-shell/                 sidebar, brand mark, header, breadcrumbs, command palette, nav row
  library/                   cards, grid, filters, entry detail, molecule dialog, badges, empty state
  dashboard/                 home sections + the EntrySummary projection
  flashcards/                the review session (deck, flip, rating, keyboard)
  worksheets/                worksheet card, practice browser, pdf.js viewer, legacy redirect
  progress/                  bookmark button
  mdx/                       MDX renderer + the custom content components
  theme-provider.tsx         next-themes wrapper
  theme-toggle.tsx           light / dark / system dropdown

content/
  taxonomy.ts                the fixed vocabularies (UNITS, CATEGORIES, …) — the one place to edit them
  molecules/*.mdx            one file per entry; filename = slug = URL
  concepts/*.mdx
  case-studies/*.mdx
  _templates/                scaffolds copied by `pnpm new`
  worksheets.json            the worksheet manifest
  AI_PROMPT.md               ready-to-paste AI drafting prompt for content writers
lib/
  content/schema.ts          Zod contract for all content (frontmatter + worksheet manifest)
  content/load.ts            build-time filesystem reader, integrity checks, taxonomy views, memoized queries
  content/types.ts           Entry / Worksheet / SearchDoc types
  progress.ts                localStorage store — bookmarks, recent, flashcard ratings
  slug.ts                    heading slugger shared with the table of contents
  utils.ts                   `cn` re-export
hooks/use-mobile.ts          media-query hook
scripts/                     validate-content, new-entry, make-sample-pdf, sync-pdfjs-assets
public/                      brand/, worksheets/, images/, and the gitignored pdf.js assets
```

### 2.4 Content pipeline (build-time data flow)

```
content/taxonomy.ts ─────────► the closed vocabularies every frontmatter is checked against
content/molecules/*.mdx ─┐
content/concepts/*.mdx  ─┤
content/case-studies/*.mdx ┤
                         ├─► gray-matter ──► Zod schema ──► integrity checks ──► memoized cache
content/worksheets.json ─┘                                                        │
                                                                                  ▼
                              getAllEntries / getMolecules / getConcepts / getCaseStudies
                              getEntry / getEntriesBySlugs / getEntriesByUnit / isMolecule
                              getWorksheets / getWorksheet / getWorksheetsByIds
                              getUnits / getFacetOptions / getSearchIndex / getNavItems
                              entryFilePath / validateContent
                                                                                  │
                                                                                  ▼
                                                     server components (pages) ──► props
                                                                                  │
                              ┌───────────────────────────────────────────────────┤
                              ▼                                                   ▼
                   MDXContent (server render)                        client components (props)
```

Key properties:

- **Everything is read once.** `lib/content/load.ts` memoizes into a module-level `cache`,
  so a build touches the filesystem exactly once regardless of page count.
- **Slug = filename.** `content/molecules/atp.mdx` is `/molecules/atp/`. There is no
  separate slug field to keep in sync.
- **`type` is derived from the directory, not from frontmatter.** The loader injects
  `molecule`, `concept` or `case-study` from `TYPE_DIR`.
- **Vocabularies are closed and centralised.** `unit`, `category`, `moleculeType`,
  `subtype`, `functions` and `issue` are Zod enums over the lists in `content/taxonomy.ts`,
  so a typo (`Ecolgy`) fails `pnpm validate:content` instead of silently creating a new
  filter value.
- **Failures are loud and located.** Validation errors are thrown as a `ContentError`
  carrying one message per offending file *and field*, so a typo names its own file.
- **Referential integrity is enforced**, which is the class of bug that is otherwise
  invisible: a `related` slug that matches no entry, a `worksheets` id absent from the
  manifest, or a manifest entry whose PDF is missing from `public/` all fail the build.

### 2.5 Rendering model

- **Server components by default.** All content pages, the sidebar, the header and the
  entry detail view are server components. MDX is rendered on the server by
  `MDXContent` (`next-mdx-remote/rsc`) and must never be imported into a client file.
- **Client components only where state or events demand it:** the library view (filters,
  dialog), the command palette, the theme toggle, the bookmark button, the home's
  recently-viewed list, the flashcards session, the PDF viewer (and its legacy redirect).
- **`EntrySummary` projection.** The home page and bookmarks pass entries to client
  components through `toEntrySummary()`, which strips `body` (large MDX) so it never
  crosses the server/client boundary. Follow this pattern for any new client component
  that needs entry data.
- **`<Suspense>` around `useSearchParams()` consumers.** The browse pages wrap
  `LibraryView` in `<Suspense fallback={<EntryGridSkeleton />}>`; `/flashcards/` and
  `/resources/practice/` wrap their query-string consumers too. Trade-off: the static
  HTML for `/all/`, `/molecules/`, `/concepts/`, `/case-studies/` and `/units/[unit]/` is
  the skeleton, and the real grid renders on hydration (the entry data *is* in the RSC
  payload). This is the cost of URL-driven filtering under static export — see §5.4.

### 2.6 Local store

`lib/progress.ts` is a hand-written external store:

- **One localStorage key:** `bio.progress.v1`, holding
  `{ bookmarked: string[], recent: {slug, at}[], cards: Record<cardId, {known, at}> }`.
  An older `reviewed` key is deliberately ignored: **reviewed tracking was removed**.
- **`useSyncExternalStore`** with `subscribe` / `getSnapshot` / `getServerSnapshot`. The
  server snapshot is a frozen `EMPTY_PROGRESS`, so SSR is stable and the client reconciles
  after hydration with no mismatch.
- **First-subscriber hydration**: storage is read lazily on the first subscription, not at
  module load, which keeps the module SSR-safe.
- **All writes are defensive.** Reads are wrapped in `try/catch` and shape-validated, so a
  corrupted or unavailable store degrades to empty rather than crashing the page.
- **Recently viewed is capped at 12** and de-duplicated by slug.

Exports: `useProgress`, `isBookmarked`, `toggleBookmark`, `pushRecent`, `rateCard`,
`resetCards`, `isCardKnown`, `knownCardCount`, `clearProgress`, plus `STORAGE_KEY` and
`EMPTY_PROGRESS`.

> `clearProgress()` wipes bookmarks, recents and card results. The bookmarks page
> deliberately does **not** use it — it removes bookmarks by looping `toggleBookmark`, so
> recent history and card ratings survive.

### 2.7 URL contract

The query string is the single source of truth for browse state.

| Param | Values | Applies to |
| --- | --- | --- |
| `q` | free text | all browse views |
| `type` | `molecule` \| `concept` \| `case-study` | `/all/` only |
| `unit` | comma-separated unit ids | `/all/`, `/molecules/`, `/concepts/`, `/case-studies/`, `/units/[unit]/` |
| `category` | comma-separated category ids | same browse views |
| `mtype` | comma-separated molecule-type ids | `/molecules/` (and `/all/`) |
| `fn` | comma-separated function ids | same browse views |
| `issue` | comma-separated issue ids | `/case-studies/` (and `/all/`) |
| `sort` | `az` \| `updated` \| `shuffle` | all browse views |
| `seed` | integer | deterministic shuffle order |
| `entry` | entry slug | `/molecules/` (opens the popup) |
| `tag` | legacy — treated as `q` | all browse views (kept for old links) |
| `worksheet` | worksheet id | `/resources/practice/` (opens the viewer) |

Behavioural rules:

- **Facets combine OR within, AND across.** `?unit=ecology,genetics&fn=energy` means
  *(ecology OR genetics) AND (energy)*. Each facet param is comma-separated.
- **`sort=shuffle` uses `seed`** through a small deterministic PRNG (`mulberry32`), so a
  shuffled order survives reloads and can be shared; "Reshuffle" writes a new seed.
- **Filters and search use `router.replace`** — they refine the current view and should not
  each become a history entry. Search is debounced (~150 ms).
- **Opening the molecule popup uses `router.push`** — this is what makes the browser back
  button close the dialog. This asymmetry is intentional and is the mechanism behind the
  "popup is deep-linkable, back closes it" guarantee.
- **Empty parameters are dropped** so URLs stay clean and shareable.
- **`usePathname()` keeps its trailing slash**, so rebuilt URLs remain valid under
  `trailingSlash: true`.
- **The filter UI is one "Filters" dropdown** (checkbox items grouped by facet, counts on
  the right) plus removable active chips and a "Clear all" action.

### 2.8 Component inventory

**App shell**

| Component | Kind | Responsibility |
| --- | --- | --- |
| `AppSidebar` | server | Brand mark, primary nav, collapsible Units and Molecule-types lists, footer links |
| `BrandMark` / `SITE_NAME` | server | `SITE_NAME = "Biobox"`; the logo slot (see §5.3) |
| `SidebarNavLink` | client | Path-aware active state (including `?query`), leading icon, optional count badge |
| `SiteHeader` | server | Sticky header: sidebar trigger, breadcrumbs, command palette, theme toggle |
| `NavBreadcrumbs` | client | Derives breadcrumbs from `usePathname()` |
| `CommandMenu` | client | ⌘K palette over the build-time search index; local filtering, ⌘K and `/` shortcuts |

**Library**

| Component | Kind | Responsibility |
| --- | --- | --- |
| `EntryCard` | mixed | One card: type badge + unit label, optional thumbnail, title (stretched link; molecule title is a `<button>` opening the dialog), 2-line summary, formula/detail, bookmark. No tag chips |
| `EntryGrid` / `EntryGridSkeleton` | server | Responsive 1/2/3-column grid; skeleton is the Suspense fallback |
| `LibraryView` | client | The URL-state brain: reads/writes all browse params, renders search + type chips + Filters dropdown + sort + chips, grid and dialog |
| `MoleculeDialog` | client | Popup content for molecules (no MDX — structured fields only) |
| `EntryDetail` | server | Shared detail body for all three types, with TOC anchor generation |
| `entry-badges` | server | `EntryTypeBadge`, `FormulaBadge`, `TagChip` |
| `EmptyState` | server | Centered muted empty state with optional clear-filters action |
| `RecentlyViewedTracker` | client | Records a visit via `pushRecent` on mount |
| `toLibraryEntries` | — | Strips `body`, resolves `related` slugs to link data for the client |

**Home**

| Component | Responsibility |
| --- | --- |
| `DashboardSearch` | Primary search; submits to `/all/?q=…` |
| `DashboardRecent` | "Continue where you left off" + exported `EntryRow` |
| `BookmarksList` | Bookmarked entries in bookmark order; two-step remove-all |
| `components/dashboard/entry-summary.ts` | `EntrySummary` type + projections (`toEntrySummary`, `toEntrySummaries`, `indexBySlug`) |

**Flashcards**

| Component | Responsibility |
| --- | --- |
| `FlashcardSession` | Deck filters (unit, mode, bookmarked-only) + the keyed `Deck`; flip, rate, requeue misses, keyboard (`Space`/`1`/`2`) |

**Worksheets**

| Component | Responsibility |
| --- | --- |
| `WorksheetCard` | One worksheet; whole card opens the viewer, with separate new-tab/download links |
| `PracticeBrowser` | Reads `?worksheet=`, opens the viewer in a dialog, closing replaces the URL |
| `WorksheetViewer` | pdf.js reader: page nav, zoom, fit-width, answer-key toggle, open/download |
| `LegacyPracticeRedirect` | Client redirect from `/support/practice/` to `/resources/practice/` |

### 2.9 MDX components

All live in `components/mdx/` and are exposed to every entry body through
`MDXContent`'s component map (no imports needed in content). Only `Figure` is a client
component; the rest are server-renderable.

| Component | Props | Notes |
| --- | --- | --- |
| `Section` | `name: string`, children | Renders the `<h2>` and its `id` itself (via `lib/slug.ts`, matching `rehype-slug`) so the TOC resolves |
| `Figure` | `src` (required), `alt` (required, non-empty), `caption?`, `credit?`, `width?`, `height?` | The image is a button that opens a zoom `Dialog`; `alt` is enforced by the validator |
| `Steps` | children (`Step`s) | Numbers its `Step` children; non-`Step` children (whitespace) dropped |
| `Step` | `title` (required), `image?`, `alt?`, children | `alt` is required whenever `image` is set (validator); `image` must be under `/images/` |
| `Compare` | `left: string`, `right: string`, `rows: [label, left, right][]` | Two-column table with real `<th scope="row">` labels |
| `KeyTerms` | children (`Term`s) | Two-column `<dl>` grid |
| `Term` | `name: string`, `href?`, `slug?`, children | `slug` resolves to an entry link at render time; `href` used only when `slug` does not resolve |
| `Callout` | `variant?: "note" \| "tip" \| "warning"`, `title?`, children | Default `note` |
| `KeyPoint` | children | One must-remember statement |
| `WorksheetLink` | `id: string` | Resolves the manifest at build time and renders nothing for an unknown id |

---

## 3. Design

### 3.1 Principles

1. **Neutral structure, one accent.** shadcn's neutral surfaces keep dense biology prose
   readable; personality is spent on a single deep green/teal accent plus the three
   entry-type accents rather than a palette.
2. **Review is four explicit pathways.** The home page offers *Review a unit*, *Exam sweep*,
   *Flashcards* and *Practice*, so "what shall I do now?" is answered by the first screen
   rather than by analytics.
3. **Notes and practice never mix.** Entries link out to worksheets; worksheets never embed
   entry prose. Cross-links only.
4. **Retrieval beats re-reading.** Flashcards never render an answer next to its own
   question until the student asks for it; card ratings are the only progress signal.
5. **Motion is functional only.** Transitions exist on hover, focus and open — never to
   decorate.

### 3.2 Design tokens

Defined once in `app/globals.css` as CSS custom properties, mapped to Tailwind utilities
through `@theme inline`. `:root` defines 35 tokens; `.dark` redefines 34 — it deliberately
omits `--radius`, which does not vary by theme.

| Group | Tokens |
| --- | --- |
| Surfaces | `--background`, `--card`, `--popover`, `--sidebar` |
| Text | `--foreground`, `--muted-foreground`, `--card-foreground`, `--sidebar-foreground`, `--accent-foreground` |
| Action | `--primary`, `--primary-foreground`, `--secondary`, `--accent`, `--destructive` |
| Structure | `--border`, `--input`, `--ring` |
| Sidebar | `--sidebar-primary`, `--sidebar-accent`, `--sidebar-border`, `--sidebar-ring` |
| Data | `--chart-1` … `--chart-5` |
| Entry types | `--molecule`, `--concept`, `--case` |
| Radius | `--radius` = `0.625rem`, plus `--radius-sm` … `--radius-4xl` derived from it |

Accent values, in OKLCH:

| Token | Light | Dark |
| --- | --- | --- |
| `--primary` | `oklch(0.47 0.108 168)` | `oklch(0.76 0.13 168)` |
| `--molecule` | `oklch(0.525 0.115 240)` | `oklch(0.74 0.115 240)` |
| `--concept` | `oklch(0.52 0.115 168)` | `oklch(0.76 0.13 168)` |
| `--case` | `oklch(0.5 0.12 55)` | `oklch(0.78 0.12 65)` |

Two custom utilities are registered globally:

- `measure` — caps prose at `72ch`.
- `tabular` — `font-variant-numeric: tabular-nums`, used on every count and readout.

**Never use raw Tailwind palette colours** (`bg-gray-100`, `text-blue-600`). Use semantic
tokens so both themes work automatically.

### 3.3 Typography

- **Geist Sans** for UI and body, **Geist Mono** for formulas and numeric data, loaded via
  `next/font/google` as `--font-geist-sans` / `--font-geist-mono`.
- Those variable names are load-bearing: `app/globals.css` maps `--font-sans` and
  `--font-mono` onto them. Renaming the font variables without updating `app/globals.css`
  silently falls back to a default family.
- One `h1` per page; body prose is set at `0.95rem` with `leading-7` inside `measure`.

### 3.4 Colour contrast — verified

All foreground/background pairs that the UI actually renders were computed from the OKLCH
tokens (OKLab → linear sRGB → WCAG 2.1 relative luminance) across **both themes** —
**0 failures**. Entry-type accents are checked twice: as text on the background, and as
text on their own 10% tint (the badge style).

| Requirement | Threshold | Examples verified |
| --- | --- | --- |
| Body and UI text | 4.5:1 | body text 19.79:1 · muted text 5.75:1 · primary-as-text 6.34:1 · sidebar active 11.00:1 |
| Non-text UI / focus ring | 3:1 | focus ring 4.61:1 (light) · 6.42:1 (dark) |
| Tinted badge text | 4.5:1 | `--molecule` on its own 10% tint 4.88:1 (light) · 4.72:1 (dark) |
| Entry-type accent vs background | 4.5:1 | `--case` 6.26:1 (light) · 9.66:1 (dark); on its own 10% tint 5.73:1 (light) · 5.18:1 (dark) |

> Historical note: light-mode `--molecule` originally measured **4.40:1** against its own
> 10% tint — a genuine AA failure found by this check. It was darkened to
> `oklch(0.525 …)`. If you change an accent token, re-run the contrast check.

### 3.5 Responsive behaviour — verified

Measured by rendering the real pages in fixed-width viewports:

| Width | Grid columns | Sidebar | Breadcrumbs |
| --- | --- | --- | --- |
| 375 px | 1 | Collapsed to a mobile sheet | Hidden |
| 768 px | 2 | Desktop sidebar, icon-collapsible | Visible |
| 1440 px | 3 | Desktop sidebar | Visible |

Breakpoints come from Tailwind's defaults; the grid uses `md:grid-cols-2 lg:grid-cols-3`
and the mobile sidebar switches at < 768 px via `useIsMobile()`. The sticky filter bar is
offset by `top-14` to match the header's height — **if you change the header height,
change the filter bar offset too.**

### 3.6 Key screen layouts

**App shell** (`app/(app)/layout.tsx`)

```
┌ SidebarProvider ────────────────────────────────────────────────┐
│ ┌ Sidebar (collapsible=icon) ─┐ ┌ SidebarInset ───────────────┐ │
│ │ [logo] Biobox               │ │ SiteHeader  (sticky h-14)   │ │
│ │ Library: Home/All/Concepts/ │ ├─────────────────────────────┤ │
│ │          Molecules/Cases    │ │ main  px-4/6/8 → max-w-6xl  │ │
│ │ Review:  Flashcards/        │ │   {children}                │ │
│ │          Practice/Bookmarks │ │                             │ │
│ │ Units ▾  (used units, n)    │ │                             │ │
│ │ Molecule types ▾ (n)        │ │                             │ │
│ │ Resources/Help/Contact      │ │                             │ │
│ │ SidebarRail                 │ │                             │ │
│ └─────────────────────────────┘ └─────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

The `max-w-6xl` and page padding live in the layout. **Pages must not add their own
horizontal padding or max-width** — doing so once caused doubled side padding.

**Home** (`/`): `h1` + one line, the primary `DashboardSearch`, a row of up to four review
tiles (Review a unit · Exam sweep · Flashcards · Practice-when-worksheets), a responsive
unit grid, then "Continue where you left off" (renders nothing when there is no history).

**Browse view**

```
h1 + one-line description
┌ sticky filter bar: [search] [type chips*] [Filters ▾] [sort ▾]           ┐
│                    active chips: [Unit ×] [Function ×]  Clear all         │
├──────────────────────────────────────────────────────────────────────────┤
│  card   card   card                                                      │
│  card   card   card        (1 / 2 / 3 columns)                           │
└──────────────────────────────────────────────────────────────────────────┘
```
*type chips appear on `/all/` only.

Card anatomy: type badge + unit label · optional image thumbnail · title (stretched link —
the molecule title is a button that opens the dialog) · 2-line clamped summary · footer with
formula/detail and the `BookmarkButton`. Hover lifts the border to `--primary/40` and adds
a small shadow.

**Entry detail:** back link, `h1`, badges, bookmark action, prominent first worksheet link,
MDX body inside `measure`, "Also known as", location/organisms for case studies,
`Functions`, related entries, worksheets, and a "Practice this topic" deep link — then, on
`xl` and above, a sticky `aria-label="On this page"` table of contents.

**Flashcards** (`/flashcards/`): deck filters (unit pills, `Terms`/`Questions`/`All cards`,
"Bookmarked only"), then a single large flip card with the type badge, a progress bar, an
"Open <entry>" link, and **Didn't know** / **Knew it** buttons (`1` / `2`); missed cards are
queued again at the end.

**Worksheet viewer:** toolbar (prev/next with `n / N`, zoom ±, fit width, answer-key toggle,
open in new tab, download) above a `max-h-[70vh]` scroll area containing the pdf.js canvas
and text layer.

### 3.7 Accessibility

- Every icon-only control has an `aria-label`; toggles additionally carry `aria-pressed`.
- Dialogs use Radix `Dialog`, which traps focus and restores it on close.
- One `h1` per page and a strictly ordered heading hierarchy.
- **Table-of-contents anchors are generated by replicating `rehype-slug`'s algorithm**
  exactly (lowercase, strip non-alphanumerics except spaces/hyphens, spaces → hyphens, and
  critically **do not collapse repeated hyphens**, because github-slugger does not). Every
  anchor on every entry page was verified to resolve.
- `prefers-reduced-motion: reduce` neutralises animations and transitions globally; smooth
  scrolling is disabled too.
- Keyboard shortcuts: `⌘K` / `Ctrl+K` toggles search, `/` focuses search (ignored while
  typing in an input, textarea, select or contenteditable), `Esc` closes dialogs, and the
  flashcard session uses `Space`/`Enter` to flip and `1`/`2` to rate.

### 3.8 PDF viewer design notes

The viewer is a `next/dynamic(..., { ssr: false })` import so pdf.js never enters the
initial bundle. Worker and font/decoder assets are pointed at `public/` paths.

Two non-obvious requirements, both discovered by testing:

1. **`standardFontDataUrl` is mandatory** for PDFs that reference a non-embedded standard
   font (plain Helvetica — extremely common in teacher-made worksheets). Without it the
   document parses and the text layer renders, but **the canvas is blank**.
2. **`wasmUrl`** is needed to decode scanned JBIG2 / JPEG2000 images.

---

## 4. Operations

### 4.1 Prerequisites

- **Node.js** — developed and verified on Node 26. Next 16 requires Node ≥ 20.
- **pnpm 11** (`packageManager` is pinned in `package.json`).

### 4.2 First run

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

`dev` and `build` both run `sync:pdfjs` first, so the pdf.js assets in `public/` are never
stale.

### 4.3 Script reference

| Script | Command | Purpose |
| --- | --- | --- |
| `pnpm dev` | `sync:pdfjs && next dev` | Dev server on :3000 |
| `pnpm build` | `sync:pdfjs && next build` | Static export into `out/` |
| `pnpm start` | `next start` | Serves the build (not meaningful for pure static output) |
| `pnpm lint` | `eslint` | Lint — must exit 0 |
| `pnpm typecheck` | `tsc --noEmit` | Types — must exit 0 |
| `pnpm validate:content` | `tsx scripts/validate-content.ts` | Content schema, referential integrity and image/alt checks, no build required |
| `pnpm new` | `tsx scripts/new-entry.ts` | Scaffold an entry from `content/_templates/` and create its image folder |
| `pnpm check` | validate → typecheck → lint → build | The full gate |
| `pnpm serve:out` | `npx serve@14 out -l 4173` | Serves the exported site for a realistic check |
| `pnpm sync:pdfjs` | `tsx scripts/sync-pdfjs-assets.ts` | Copies worker/fonts/wasm from `node_modules` into `public/` |
| `pnpm make:sample-pdfs` | `tsx scripts/make-sample-pdf.ts` | Regenerates the four placeholder worksheet PDFs |

> `validate:content` uses **`tsx`**, not `node --experimental-strip-types`: Node's ESM
> resolver does not add file extensions, so extensionless relative imports fail under it.

### 4.4 Authoring content

One file per entry, in a directory that matches its type; the filename is the slug and
therefore the URL:

```
content/molecules/atp.mdx        →  /molecules/atp/
content/concepts/osmosis.mdx     →  /concepts/osmosis/
content/case-studies/lake-erie.mdx →  /case-studies/lake-erie/
```

The scaffolder copies the matching template and makes the image folder:

```bash
pnpm new <concept|molecule|case-study> <kebab-slug>
# pnpm new concept active-transport
#   → content/concepts/active-transport.mdx
#   → public/images/concept/active-transport/
```

Then always run:

```bash
pnpm validate:content
```

`CONTRIBUTING.md` walks a non-developer through the whole workflow (branch → scaffold →
draft with `content/AI_PROMPT.md` → images → validate → PR). `content/AI_PROMPT.md` is a
ready-to-paste prompt that lists the current taxonomy ids.

**Frontmatter contract** (full detail in `lib/content/schema.ts`):

| Field | Required | Rules |
| --- | --- | --- |
| `title` | yes | 1–80 characters |
| `summary` | yes | 1–180 characters, shown clamped to 2 lines on the card and used as the flashcard answer |
| `unit` | yes | one id from `UNITS` in `content/taxonomy.ts` |
| `category` | no | one id from `CATEGORIES`; applies to every entry type |
| `functions` | no | ids from `FUNCTIONS`, default `[]` — any entry type may list several |
| `image` | no | hero/card image, a site path starting `/images/` |
| `cards` | no | `{ q, a }[]`, default `[]` — team-written flashcards |
| `aliases` | no | `string[]`, default `[]` — hidden search keywords |
| `tags` | no | `string[]`, default `[]` — **search keywords only**; never a filter axis and not shown on the library cards (the Bookmarks page still renders up to three as chips) |
| `related` | no | `string[]` — **must be existing entry slugs** |
| `worksheets` | no | `string[]` — **must be ids from `content/worksheets.json`** |
| `featured` | no | `boolean`, default `false` |
| `updated` | no | `YYYY-MM-DD`, **quoted or unquoted both work** |
| `moleculeType` | molecules | one id from `MOLECULE_TYPES` |
| `subtype` | no (molecules) | one id from `SUBTYPES` |
| `formula` | no (molecules) | e.g. `C10H16N5O13P3` |
| `location` | no (case studies) | e.g. `Lake Erie, North America` |
| `organisms` | no (case studies) | `string[]`, default `[]` |
| `issue` | case studies | one id from `ISSUES` |

Do **not** set `type` — it is derived from the directory.

`updated` deserves a note: YAML parses an *unquoted* ISO date into a JavaScript `Date`. The
schema accepts `Date | string` and normalises via `toISOString`, which is UTC-stable —
local date getters would shift the calendar day by one in negative-offset timezones.

**Required sections.** The body is written as `<Section name="…">` blocks. Missing
sections are reported as *warnings* (not errors) by `pnpm validate:content`:

- **Concept:** Overview, Key terms, Process, Diagram, Exam tip
- **Molecule:** Structure, Function, Where found
- **Case study:** Background, Cause, Effects, Outcome, Key concepts

**MDX body.** Standard Markdown plus GFM pipe tables, and the custom components in §2.9
(no imports needed). A representative body:

```mdx
<Section name="Overview">
  Osmosis is the net movement of water across a partially permeable membrane.
</Section>

<KeyPoint>Water moves down a water potential gradient.</KeyPoint>

<Callout variant="tip" title="Exam tip">   <!-- note | tip | warning -->
  Body text.
</Callout>

<Figure src="/images/concept/osmosis/plant-cell.png" alt="…" caption="…" credit="…" />

<Steps>
  <Step title="1. Substrate binds">The substrate fits the active site.</Step>
</Steps>

<Compare left="Diffusion" right="Active transport" rows={[["Energy needed", "No", "Yes (ATP)"]]} />

<KeyTerms>
  <Term name="Water potential" slug="osmosis">The tendency of water to move.</Term>
</KeyTerms>

<WorksheetLink id="respiration-practice" />
```

`<Figure>` renders a plain `<img>` from `public/`, so place images in `public/images/`.
`<WorksheetLink>` resolves the manifest at build time and renders nothing for an unknown id.

### 4.5 Adding a worksheet

1. Put the PDF in `public/worksheets/`.
2. Add an entry to `content/worksheets.json`:

```json
{
  "id": "enzyme-activity-data",
  "title": "Enzyme activity — data-based worksheet",
  "description": "Plot, describe and explain a temperature/rate data set.",
  "file": "/worksheets/enzyme-activity-data.pdf",
  "answerKey": "/worksheets/enzyme-activity-answers.pdf",
  "tags": ["enzymes", "data-based"],
  "source": "Teacher worksheet",
  "updated": "2026-01-15"
}
```

`id` must be lowercase kebab-case; `file` and `answerKey` are absolute site paths. A
present `answerKey` makes the viewer show an **Answer key** toggle.

3. Reference the `id` from an entry's `worksheets:` frontmatter or an inline
   `<WorksheetLink id="…" />`.
4. Run `pnpm validate:content`.

> **Copyright.** Redistributing real exam-board past papers is a licensing problem. Prefer
> teacher-made, self-authored, or officially published sample material. The three PDFs that
> ship here are auto-generated placeholders and say so on every page.

### 4.6 Verifying a change

```bash
pnpm check                       # validate → typecheck → lint → build  (the gate)
pnpm serve:out                   # then open http://localhost:4173
```

Against the exported output, check:

1. Every route returns 200; an unknown slug returns 404.
2. `/molecules/?entry=atp` opens the popup **and** the back button closes it.
3. A concept or case-study card navigates; a molecule card opens a popup.
4. Search, each facet and each sort write the URL and survive a reload; `?sort=shuffle&seed=…`
   is stable across reloads.
5. `/flashcards/?unit=…&mode=term` filters the deck and a missed card returns.
6. Bookmarks, recently-viewed and card ratings survive a reload.
7. Light and dark both render; contrast still passes.
8. Every in-page anchor resolves:
   `grep -o 'href="#[^"]*"' out/concepts/*/index.html` against the corresponding `id=`.
9. Responsive at 375 / 768 / 1440 px.

### 4.7 Deployment

`pnpm build` emits a fully static `out/`. Deploy that directory.

- **Vercel / Netlify** — zero config. Build command `pnpm build`, publish directory `out`.
- **GitHub Pages, user/org root site** — deploy `out/` as-is.
- **GitHub Pages, project site** served from `/<repo>/` — set `basePath` and
  `assetPrefix` in `next.config.ts` **and** prefix the pdf.js asset paths
  (`workerSrc`, `standardFontDataUrl`, `wasmUrl`) with the same base path, otherwise the
  viewer loads a worker from the wrong origin and hangs on loading.

### 4.8 Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| Build fails: *Page with searchParams cannot be statically exported* | A page read the `searchParams` prop | Move the read into a client component using `useSearchParams()` inside `<Suspense>` |
| Build fails on a dynamic route | Missing/unenumerated `generateStaticParams()` | Enumerate every parameter |
| 404 in the deployed site, works locally | Missing trailing slash, or GitHub Pages `basePath` not set | Check `href`s end with `/`; set `basePath` |
| Viewer stuck on "Loading PDF…", console shows `Unknown action from worker: test` | Main pdf.js and worker versions differ | Keep `pdfjs-dist` **out of top-level dependencies**; re-run `pnpm sync:pdfjs` |
| Viewer renders a blank white canvas, text layer fine | Missing standard font data | Ensure `standardFontDataUrl` is set and `public/standard_fonts/` exists (`pnpm sync:pdfjs`) |
| Scanned/image PDFs show blank pages | Missing wasm decoders | Ensure `wasmUrl` is set and `public/wasm/` exists |
| `validate:content` throws `ERR_MODULE_NOT_FOUND` | Running it with Node instead of `tsx` | Use `pnpm validate:content` |
| `validate:content` names an unknown `unit`/`category`/… | Typo, or the value is not in `content/taxonomy.ts` | Copy the exact id, or add it to `content/taxonomy.ts` |
| `pnpm install` refuses to run, mentions ignored build scripts | pnpm blocked a dependency's install step | Approve it in `pnpm-workspace.yaml` under `allowBuilds` |
| `updated` rejected as "expected string, received Date" | Unquoted date hitting an older schema | Already fixed — the schema accepts dates; otherwise quote it |
| Lint reports thousands of problems | The copied pdf.js worker is being linted | `public/pdf.worker.min.mjs` etc. are already in `eslint.config.mjs` ignores |
| Content edit has no effect | The loader memoizes at module scope | Restart the dev server |

---

## 5. Maintenance notes

### 5.1 Health check

`pnpm check` must exit 0. Current status — all green:

```
✓ 14 entries parsed and schema-valid  (8 molecules, 5 concepts, 1 case study)
✓ 3 worksheets in the manifest
✓ all `related` slugs resolve
✓ all `worksheets` ids resolve
✓ every worksheet PDF exists in public/
✓ every `image` and MDX image path exists, with non-empty alt text
✓ typecheck  exit 0
✓ lint       exit 0
✓ build      exit 0  (37 static pages; 35 index.html + 404 + icon.svg)
```

`validate:content` also prints one advisory warning against the seed content
(`natural-selection` has no `functions`). Warnings are not failures.

### 5.2 Dependency hazards

1. **Never add `pdfjs-dist` as a top-level dependency.** `react-pdf` pins an exact version,
   and the pdf.js worker protocol is not stable across minor releases. Adding a top-level
   copy shadows react-pdf's own, the two disagree, and the viewer breaks. `sync:pdfjs`
   resolves `pdfjs-dist` *through react-pdf* on purpose — keep it that way.
2. **The pdf.js assets are gitignored** (`public/pdf.worker.min.mjs`,
   `public/standard_fonts/`, `public/wasm/`) because they are copied from `node_modules`.
   Any fresh clone must run `pnpm sync:pdfjs` — which `dev` and `build` already do.
3. **Do not add `cmaps/`** unless you host CJK PDFs; it is ~1.6 MB of encodings.
4. **Tailwind v4 + shadcn drift.** shadcn's generated `components/ui/*` files are treated as
   vendored. Re-running `shadcn add --overwrite` may change their APIs; re-run `pnpm check`
   afterwards.

### 5.3 Where to change what

| I want to… | Edit |
| --- | --- |
| Add/rename a unit, category, molecule type, subtype, function or issue | `content/taxonomy.ts` (one file; every frontmatter is checked against it) |
| Change the required body sections per type | `REQUIRED_SECTIONS` in `content/taxonomy.ts` |
| Add or edit an entry | `content/molecules/*.mdx`, `content/concepts/*.mdx`, `content/case-studies/*.mdx` (or `pnpm new`) |
| Change an entry template / the scaffolder | `content/_templates/*.mdx`, `scripts/new-entry.ts` |
| Change the content schema or its checks | `lib/content/schema.ts`, `lib/content/load.ts`, `scripts/validate-content.ts` |
| Add a worksheet | `public/worksheets/*.pdf` + `content/worksheets.json` |
| **Swap in the real logo** | Drop `logo.svg`/`logo.png`/`logo.webp` into `public/brand/` and rebuild — no code change (`components/app-shell/brand.tsx`). Favicon: `app/icon.svg` |
| Change the site name | `SITE_NAME` in `components/app-shell/brand.tsx` (and `app/layout.tsx` metadata) |
| Change colours, radii or fonts | `app/globals.css` (then re-check contrast) |
| Add a shadcn primitive | `pnpm dlx shadcn@latest add <name>` |
| Change the sidebar's contents or order | `components/app-shell/app-sidebar.tsx` |
| Change a browse filter or URL param | `components/library/library-view.tsx` |
| Change a card | `components/library/entry-card.tsx` |
| Change the popup's contents | `components/library/molecule-dialog.tsx` |
| Change the entry detail layout | `components/library/entry-detail.tsx` |
| Change the flashcard session | `components/flashcards/flashcard-session.tsx` |
| Change the PDF toolbar | `components/worksheets/worksheet-viewer.tsx` |
| Change what the home page shows | `app/(app)/page.tsx` + `components/dashboard/*` |
| Edit the Books / Articles lists, or the contact address | `app/(app)/resources/page.tsx`, `app/(app)/support/page.tsx` |
| Change global spacing | `app/(app)/layout.tsx` (page padding lives there, once) |

### 5.4 Known limitations

1. **PDF pixel rendering could not be verified in the automation browser.** The viewer
   loads the document (correct page count), extracts a correct text layer, and sizes the
   canvas correctly — but `page.render()` hangs. This reproduces in **raw pdf.js outside
   this application**, at two pdf.js versions, with and without font data, while a plain
   canvas `fillRect` control succeeds. The cause is that the automation browser's
   `OffscreenCanvas` reports *"has no rendering context"*, and pdf.js 6 uses
   `new OffscreenCanvas` internally. **Confirm once in a normal browser.**
2. **Browse grids are client-rendered.** Their static HTML is a skeleton; the grid renders
   on hydration. Functional with JS, no no-JS fallback. Inherent to URL-driven filtering
   under static export (§2.5).
3. **RSC prefetch falls back to full navigation** on a plain static file server, because
   `?_rsc=` requests are not rewritten to the `.txt` payloads. Navigation still works;
   hosts like Vercel/Netlify handle it natively.
4. **Content accuracy is unverified by design.** Nothing in the app checks biology. The
   seed entries deliberately avoid numeric claims (no set points, ATP yields, kPa values or
   temperatures) and state accepted accounts qualitatively.
5. **No tests.** Verification is the script gate plus the manual checklist in §4.6.
6. **The git repository is initialised but has no commits yet.** `CONTRIBUTING.md` assumes
   a remote will be created before content writers start.
7. **Resources and contact are placeholders.** The Books list is a single placeholder and
   the Articles list (Khan Academy, BioNinja, Amoeba Sisters, ibo.org) lives in an easily
   edited array in `app/(app)/resources/page.tsx`; `CONTACT_EMAIL` in
   `app/(app)/support/page.tsx` is `biobox-team@example.com`.
8. **Tags are search keywords only.** They are not a filter axis; the library cards do not
   show them. They do reach the command-palette and browse-search haystacks, and the
   Bookmarks page still renders up to three `TagChip`s per entry (a leftover from the
   card design that predates the taxonomy facets).

---

## 6. Design decision record

Each entry records a decision, its rationale, and its cost — so a future change can be made
knowingly rather than by accident.

| # | Decision | Rationale | Cost accepted |
| --- | --- | --- | --- |
| 1 | Static export, no backend | ~95% of the value is content + browsing; removes auth, DB, and hosting complexity | No server features; all state client-side |
| 2 | Library-first, with review on top | Browsing is the product; flashcards and practice are review aids, not a practice engine | No spaced repetition or graded quizzes |
| 3 | Three independent libraries; `All` is the union | Avoids maintaining the same molecule twice; a case study is its own shape | Three directories, one filter axis |
| 4 | Closed vocabularies in `content/taxonomy.ts` | A typo fails validation instead of creating a messy filter; the team edits one file | Adding a value is a one-line code edit |
| 5 | Molecule → popup; concept / case study → page | Molecules are short reference cards; concepts and case studies are long-form prose | Two detail paths to maintain |
| 6 | Popup state in the query string via `router.push` | Keeps popups deep-linkable and makes back close them | Browse HTML is client-rendered (§5.4) |
| 7 | Notes and practice are separate resources | Prevents answer leakage; protects retrieval practice | Entries need an explicit cross-link |
| 8 | Light + dark from day one | Retrofitting a second theme onto custom components is expensive | Designed and contrast-checked twice |
| 9 | Bookmarks, recents and card ratings in `localStorage` via `useSyncExternalStore` | No accounts, no privacy exposure, no hydration mismatch | Not synced across devices |
| 10 | Review is four explicit pathways on the home page | Answers "what shall I do now?" without an analytics page | Home carries more chrome |
| 11 | `tsx` for scripts instead of Node type-stripping | Node's ESM resolver does not add extensions | One extra dev dependency |
| 12 | pdf.js assets synced from `node_modules` at build time | Guarantees the worker matches the library that consumes it | Assets gitignored; a sync step is mandatory |

---

## 7. End-user usage (operations, student side)

1. **Start at the home page.** Search for any term, or pick a review pathway: *Review a
   unit*, *Exam sweep*, *Flashcards*, or *Practice* (shown when worksheets exist). The unit
   grid and "Continue where you left off" sit below.
2. **Browse** via `All` for a flat index, or `Concepts` / `Molecules` / `Case studies` for
   one library, or `Units` for a topic group. Filter by unit, category, molecule type,
   function or issue (the **Filters** dropdown), search, or sort A–Z / recently updated /
   shuffle — the URL reflects the filters, so a filtered view can be bookmarked or shared.
3. **Read an entry.** Molecules open as a quick popup (with a link to the full page if you
   want one); concepts and case studies open as full pages with a table of contents.
4. **Bookmark.** The star on any card or entry saves it to `Bookmarks`. Bookmarks,
   recently-viewed and flashcard ratings are stored in your browser only.
5. **Review with flashcards.** `Flashcards` builds a deck of one term card per entry plus
   any team-written cards; filter by unit, by `Terms`/`Questions`, or to bookmarks only.
   Rate each card *Knew it* / *Didn't know* — missed cards come back at the end.
6. **Practise.** `Resources → Practice` (or the sidebar's `Practice`) lists the worksheets.
   Click one to read it in the app — page navigation, zoom, fit-width, download, and an
   answer-key toggle where available.
7. **Come back.** Bookmarks, recently-viewed and card ratings persist across visits; the
   home page shows where you left off.

> Clearing your browser's site data for this origin resets everything. Nothing is
> uploaded anywhere.
