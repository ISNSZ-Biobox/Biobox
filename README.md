# Biobox

A static, local-first biology reference site: three browsable libraries (**Molecules**,
**Concepts** and **Case studies**), a union **All** view, a **PDF worksheet** repository
with an in-app viewer, and flashcards built from the content.

No accounts, no database, no server runtime. Bookmarks, recently-viewed and flashcard
ratings live in your browser's `localStorage`; nothing is uploaded anywhere.

Built with **Next.js (App Router) + React + Tailwind v4 + shadcn/ui**, exported as static
HTML/CSS/JS.

> **Full engineering reference: [`functiondoc.md`](./functiondoc.md)** — architecture,
> design system, operations runbooks, troubleshooting and the design decision record.
> **Writing content? Read [`CONTRIBUTING.md`](./CONTRIBUTING.md)** and paste
> **[`content/AI_PROMPT.md`](./content/AI_PROMPT.md)** into ChatGPT/Claude for a first draft.
> This README is just the quick start.

---

## Quick start

```bash
pnpm install
pnpm dev            # http://localhost:3000
```

Other scripts:

| Script | What it does |
| --- | --- |
| `pnpm validate:content` | Schema-checks every content file, cross-link, and image. Run this after writing content. |
| `pnpm new` | `pnpm new <concept\|molecule\|case-study> <slug>` — scaffold an entry from a template. |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm build` | Static export into `out/` |
| `pnpm check` | validate → typecheck → lint → build, in that order |
| `pnpm serve:out` | Serves the exported `out/` on http://localhost:4173 |
| `pnpm sync:pdfjs` | Copies the pdf.js worker / fonts / wasm out of `node_modules` into `public/` |
| `pnpm make:sample-pdfs` | Regenerates the placeholder worksheet PDFs |

`pnpm dev` and `pnpm build` both run `sync:pdfjs` first, so the pdf.js runtime assets in
`public/` are never stale. Those assets are gitignored because they are copied from
`node_modules`.

---

## Changing the brand

- **Logo:** drop `logo.svg` (preferred), `logo.png` or `logo.webp` into `public/brand/` and
  rebuild — the top-left mark picks it up with no code change. Until then a "Biobox" mark
  with a DNA icon is shown. (`public/brand/README.md` has the same note.)
- **Favicon:** replace `app/icon.svg`.
- **Site name:** `SITE_NAME` in `components/app-shell/brand.tsx`.

---

## Adding content

One file per entry. The **filename is the slug**, which is the URL, and the directory is
the entry type:

```
content/molecules/atp.mdx           ->  /molecules/atp/
content/concepts/osmosis.mdx        ->  /concepts/osmosis/
content/case-studies/lake-erie.mdx  ->  /case-studies/lake-erie/
```

The quickest route is the scaffolder, which copies a template from `content/_templates/`
and creates the image folder:

```bash
pnpm new concept active-transport
```

After adding or editing files, run:

```bash
pnpm validate:content
```

It fails with a file-and-field-specific message on anything wrong, and also checks that
every `related` slug and every `worksheets` id actually resolves, that the worksheet PDFs
exist, and that every image path exists with non-empty alt text. It only *warns* about a
missing required section. Fix every error before building.

### Entry frontmatter

```yaml
---
title: ATP                       # required, max 80 chars
summary: One complete sentence.  # required, max 180 chars, clamped to 2 lines on the card
unit: molecular-biology          # required, one id from content/taxonomy.ts (UNITS)
category: biochemistry           # optional, one id from CATEGORIES
functions: [energy, metabolism]  # optional, ids from FUNCTIONS
aliases: [adenosine triphosphate]
tags: [energy, metabolism]       # hidden search keywords; not a filter axis (Bookmarks shows them)
related: [glucose, enzyme-action]        # other entry slugs
worksheets: [respiration-practice]       # ids from content/worksheets.json
image: /images/molecule/atp/atp.png      # optional card/hero image (must be under /images/)
cards:                                    # optional custom flashcards
  - q: Where is the energy stored in ATP?
    a: In the bond between the terminal phosphate groups.
updated: 2025-11-02                       # YYYY-MM-DD
---
```

Molecules additionally require `moleculeType` and accept `subtype` and `formula`:

```yaml
moleculeType: nucleotide          # required, one id from MOLECULE_TYPES
subtype: nucleotide               # optional, one id from SUBTYPES
formula: C10H16N5O13P3
```

Case studies require `issue` and accept `location` and `organisms`:

```yaml
issue: eutrophication             # required, one id from ISSUES
location: Lake Erie, North America
organisms: [cyanobacteria, zebra mussel]
```

`type` is derived from the directory — do not set it. The allowed ids live in
`content/taxonomy.ts`; that is the one file to edit when the team agrees on a new unit,
category, molecule type, function or issue.

`updated` may be written with or without quotes — YAML parses an unquoted date into a
`Date`, and the schema normalises it back to `YYYY-MM-DD` (via UTC, so the calendar day
never shifts with your timezone).

### Writing the body

The body is MDX. Standard Markdown works, including pipe tables (GFM). Write it as
`<Section name="…">` blocks (the required section names per type are listed in
`CONTRIBUTING.md` and in `REQUIRED_SECTIONS`). Custom components are available as JSX
tags — there is nothing to import:

```mdx
<Section name="Overview">
  Osmosis is the net movement of water across a partially permeable membrane.
</Section>

<KeyPoint>Water moves down a water potential gradient.</KeyPoint>

<Callout variant="tip" title="Exam tip">
  Variants are `note`, `tip` and `warning`.
</Callout>

<Figure src="/images/concept/osmosis/plant-cell.png" alt="..." caption="..." credit="..." />

<Steps>
  <Step title="1. Substrate binds">The substrate fits the active site.</Step>
</Steps>

<Compare left="Diffusion" right="Active transport" rows={[["Energy needed", "No", "Yes (ATP)"]]} />

<KeyTerms>
  <Term name="Water potential" slug="osmosis">The tendency of water to move.</Term>
</KeyTerms>

<WorksheetLink id="respiration-practice" />
```

`<Figure>` renders a plain `<img>` from `/public`, so put images in
`public/images/<type>/<slug>/`; its `alt` is required. `<WorksheetLink>` resolves the
worksheet at build time and renders nothing if the id is unknown. `space`/`1`/`2` drive the
flashcard session, which renders the same custom components.

---

## Adding a worksheet

1. Drop the PDF into `public/worksheets/`.
2. Add an entry to `content/worksheets.json`:

```json
{
  "id": "enzyme-activity-data",
  "title": "Enzyme activity — data-based worksheet",
  "description": "Plot, describe and explain a temperature/rate data set.",
  "file": "/worksheets/enzyme-activity-data.pdf",
  "answerKey": "/worksheets/enzyme-activity-answers.pdf",
  "tags": ["enzymes", "data-based"],
  "source": "Teacher worksheet"
}
```

3. Optionally reference the `id` from an entry's `worksheets:` frontmatter and/or an
   inline `<WorksheetLink id="…" />`.
4. Run `pnpm validate:content`.

`answerKey` is optional; when present the viewer shows an **Answer key** toggle.

> **On copyright:** redistributing real IB (or other exam board) past papers is a
> licensing problem. Prefer teacher-made, self-authored, or officially published sample
> material. The sample PDFs that ship here are auto-generated placeholders and say so on
> every page.

---

## How it is put together

```
app/
  layout.tsx                 root layout, fonts, theme provider
  icon.svg                   favicon
  (app)/                     everything inside the sidebar shell
    layout.tsx               SidebarProvider + header + main
    page.tsx                 home: search, review tiles, unit grid, recently viewed
    all/                     union browse view
    concepts/  concepts/[slug]/
    molecules/ molecules/[slug]/
    case-studies/ case-studies/[slug]/
    units/     units/[unit]/
    flashcards/              deck builder + review session
    bookmarks/               saved entries
    resources/  resources/practice/
    support/  support/faq/  support/practice/ (legacy redirect)
  not-found.tsx              404
components/
  ui/                        shadcn primitives
  app-shell/                 sidebar, brand, header, command palette, breadcrumbs
  library/                   cards, grid, filters, molecule dialog, entry detail, badges
  dashboard/                 home sections + the EntrySummary projection
  flashcards/                the review session
  worksheets/                worksheet card, practice browser, pdf.js viewer
  progress/                  bookmark button
  mdx/                       MDX renderer and the custom components
content/
  taxonomy.ts                the fixed vocabularies — the one place to edit them
  molecules/ concepts/ case-studies/  the entries
  _templates/                scaffolds used by `pnpm new`
  worksheets.json            the worksheet manifest
lib/
  content/schema.ts          zod contract for all content
  content/load.ts            build-time reader, integrity checks, taxonomy views
  progress.ts                localStorage store (bookmarks, recent, card ratings)
scripts/                     validate-content, new-entry, make-sample-pdf, sync-pdfjs-assets
```

### Design decisions worth knowing

- **Static export.** `output: "export"` means no server actions, API routes, middleware,
  or `next/headers`. Every dynamic route needs `generateStaticParams`. A page that reads
  the `searchParams` **prop** would break the export, so filters, the molecule popup and
  the worksheet viewer are driven by `useSearchParams()` inside client components wrapped
  in `<Suspense>`.
- **Molecules open as a popup, concepts and case studies open as pages.** Clicking a
  molecule card sets `?entry=<slug>` and opens a dialog, so the popup is still
  deep-linkable and the back button closes it. A full molecule page exists at
  `/molecules/<slug>/` as the fallback target.
- **One place for the vocabularies.** Units, categories, molecule types, subtypes,
  functions and issues all live in `content/taxonomy.ts`; frontmatter is validated against
  them, so a typo fails `pnpm validate:content` rather than creating a stray filter value.
- **Tags are search keywords only.** They are not a filter axis and are not shown on the
  library cards (the browse filters are the taxonomy facets); the Bookmarks page still
  renders up to three per entry.
- **Notes and practice never mix.** Entries link out to worksheets; worksheets never
  embed entry prose.
- **The PDF viewer is version-coupled to `react-pdf`.** react-pdf pins an exact
  `pdfjs-dist` version, and the pdf.js worker protocol is not stable across minor
  releases. `pnpm sync:pdfjs` therefore resolves `pdfjs-dist` *through react-pdf* and
  copies that worker, rather than copying a top-level one. Mixing versions fails at
  runtime with `Unknown action from worker: test` while the viewer sits on its loading
  state. Do not add `pdfjs-dist` as a top-level dependency — that is what caused the
  mismatch originally.
- **The viewer passes `standardFontDataUrl` and `wasmUrl`.** pdf.js cannot paint a PDF
  that references a non-embedded standard font (plain Helvetica, which is very common in
  teacher-made worksheets) without `standard_fonts/`, and cannot decode scanned JBIG2 /
  JPEG2000 images without `wasm/`. Both are synced into `public/` by `pnpm sync:pdfjs`.
  Without them the document parses and the text layer renders, but the canvas is blank.
- **Local data is local only.** `lib/progress.ts` keys `bio.progress.v1` and stores
  `bookmarked`, `recent` and `cards` (flashcard ratings). It is written as an external
  store so the server renders a stable empty snapshot and the client reconciles without a
  hydration mismatch. Clearing site data resets it — reviewed/progress tracking was
  intentionally removed.
- **Theme.** Neutral surfaces with a single deep green/teal accent plus one accent per
  entry type, light and dark from the start. Every foreground/background pair in both
  themes is verified to meet WCAG AA (4.5:1 for text, 3:1 for the focus ring).

---

## Deploying

`pnpm build` emits a fully static `out/`. Deploy that directory anywhere.

- **Vercel / Netlify** — zero config; the build command is `pnpm build`, output `out`.
- **GitHub Pages, this project's setup** — every push to `biobox-nextjs` publishes the site
  to [`ISNSZ-Biobox.github.io`](https://github.com/ISNSZ-Biobox/ISNSZ-Biobox.github.io) at
  <https://isnsz-biobox.github.io/>. `.github/workflows/deploy-pages.yml` builds, runs the
  full `pnpm check` gate, and pushes the export there; the Pages repository holds generated
  output only. Authenticating that cross-repository push needs a deploy key — see the
  workflow's header comment.
- **Anywhere else static** — `pnpm build`, then upload `out/`. Root-path hosting needs no
  config change. For a *project* page served from `/<repo>/`, set `basePath` and
  `assetPrefix` in `next.config.ts` and change the pdf.js `workerSrc` to include the prefix.

---

## Content accuracy

Nothing in this app verifies biology. The seed entries are written to be correct and are
intended as scaffolding to replace, but **you own the accuracy of anything you write**.

---

## Licence

- **Code** — MIT (`LICENSE`). Use it, change it, ship it; keep the copyright notice.
- **Content** — CC BY 4.0 (`LICENSE-CONTENT`): the biology entries, the worksheet PDFs and
  the prose of the site. Reuse and adapt freely, including commercially, with attribution.
