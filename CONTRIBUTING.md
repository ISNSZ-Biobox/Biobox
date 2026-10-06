# Contributing to Biobox

Biobox is a biology review library for IB students. Each entry is one MDX file that you
write with AI help, check, and then open as a **pull request (PR)** for a teammate to
review. You do not need to be a developer — if you can edit a text file and copy-paste a
few commands, you can add an entry.

> The site **maintainer creates the GitHub repository** the first time. Ask them for the
> repo link and push access before you start.

## 1. One-time setup

1. Install **Node.js 20 or newer** — https://nodejs.org (the LTS version is fine).
2. Install **pnpm** — https://pnpm.io/installation, or run `npm install -g pnpm`.
3. **Clone the repository** (ask the maintainer for the link):
   `git clone <repo-url>` then `cd biobox`.
4. **Install dependencies:** `pnpm install`
5. **Check it runs:** `pnpm dev`, then open http://localhost:3000 (`Ctrl+C` stops it).

If `pnpm install` complains about "ignored build scripts", approve them in
`pnpm-workspace.yaml` under `allowBuilds` — the maintainer can help.

## 2. The workflow — six steps

1. **Make a branch** — see §9.
2. **Create the file from a template:** run `pnpm new <type> <slug>`. `<type>` is
   `concept`, `molecule` or `case-study`; `<slug>` is the file name and the URL, in
   lowercase-with-hyphens. `pnpm new concept active-transport` copies
   `content/_templates/concept.mdx` to `content/concepts/active-transport.mdx` (folders
   are `concepts/`, `molecules/`, `case-studies/`).
3. **Fill it in with AI help.** Paste `content/AI_PROMPT.md`, your template file and your
   class notes into ChatGPT/Claude, then paste the answer back. Read it yourself — you are
   responsible for the biology.
4. **Add your images** to `public/images/<type>/<slug>/` (§6).
5. **Validate and preview**, and fix anything the first command reports:

   ```bash
   pnpm validate:content
   pnpm dev                # read your entry at http://localhost:3000
   ```

6. **Commit, push and open a PR** for review (§9). A teammate comments; you edit and push again.

## 3. Field reference

Frontmatter is the block between the `---` lines at the top of the file.

| Field | Required | Applies to | Notes |
| --- | --- | --- | --- |
| `title` | Yes | all | Entry name, **max 80 characters**. |
| `summary` | Yes | all | **Max 180 characters**, one sentence ending in a full stop. Shown on cards and used as the flashcard answer. |
| `unit` | Yes | all | IB topic — one `id` from `UNITS` in `content/taxonomy.ts`. |
| `category` | No | all | One `id` from `CATEGORIES`. |
| `functions` | No | all | List of `FUNCTIONS` `id`s (e.g. `transport`, `energy`). |
| `tags` | No | all | Free keywords for **search only** — never shown to students. |
| `aliases` | No | all | Alternative names, so search finds the entry. |
| `related` | No | all | Other entries' slugs. Each **must already exist**. |
| `worksheets` | No | all | `id`s from `content/worksheets.json`. |
| `image` | No | all | Card thumbnail, e.g. `/images/concept/active-transport/membrane.png`. |
| `cards` | No | all | A few custom flashcards, each `{ q: "…", a: "…" }`. |
| `updated` | Yes | all | Date last changed, `YYYY-MM-DD`. |
| `moleculeType` | Yes | molecule | One `id` from `MOLECULE_TYPES` (e.g. `protein`). |
| `subtype` | No | molecule | One `id` from `SUBTYPES` (e.g. `enzyme`). |
| `formula` | No | molecule | Chemical formula, e.g. `C10H16N5O13P3`. |
| `issue` | Yes | case-study | One `id` from `ISSUES` (e.g. `eutrophication`). |
| `location` | No | case-study | Where it happened, e.g. `Lake Erie, North America`. |
| `organisms` | No | case-study | List of the main species involved. |

The allowed `id`s live in `content/taxonomy.ts` — copy them **exactly** (`Ecolgy` fails
validation). Only the maintainer can add a new unit or category (a one-line edit to that
file). `content/AI_PROMPT.md` has the current lists ready to paste.

## 4. Required sections per type

Write the body as `<Section name="…">` blocks, in this order. Missing sections are
reported by `pnpm validate:content`. Markdown (headings, lists, bold, tables) goes inside.

- **Concept:** `Overview`, `Key terms`, `Process`, `Diagram`, `Exam tip`
- **Molecule:** `Structure`, `Function`, `Where found`
- **Case study:** `Background`, `Cause`, `Effects`, `Outcome`, `Key concepts`

```mdx
<Section name="Overview">
Osmosis is the net movement of water across a partially permeable membrane.
</Section>
```

## 5. Component cheat-sheet

**A must-remember point, and a callout box** (`variant` is `note`, `tip` or `warning`; `title` optional):

```mdx
<KeyPoint>Water moves down a water potential gradient, not a concentration gradient.</KeyPoint>

<Callout variant="warning" title="Common error">
Do not describe osmosis as solute movement.
</Callout>
```

**A diagram (click to zoom)** — `alt` is **required** and must describe the image;
`src` must point at a real file in `public/`:

```mdx
<Figure
  src="/images/concept/osmosis/plant-cell.png"
  alt="A turgid plant cell next to a plasmolysed one, showing the vacuole and cell wall"
  caption="Water potential and the plant cell"
  credit="Drawn by A. Student, CC0"
/>
```

**A process, step by step** (`image` and `alt` are optional on each step):

```mdx
<Steps>
  <Step title="1. Substrate binds" image="/images/concept/enzyme-action/binding.png" alt="Enzyme active site with substrate bound">
  The substrate fits the active site, forming an enzyme–substrate complex.
  </Step>
  <Step title="2. Reaction occurs">
  The active site lowers the activation energy and the products form.
  </Step>
</Steps>
```

**A side-by-side comparison** — each row is `["Row label", "left text", "right text"]`:

```mdx
<Compare
  left="Diffusion"
  right="Active transport"
  rows={[
    ["Energy needed", "No (passive)", "Yes (ATP)"],
    ["Direction", "Down the gradient", "Against the gradient"],
  ]}
/>
```

**Key vocabulary** — use `slug="existing-slug"` only when there is already an entry:

```mdx
<KeyTerms>
  <Term name="Water potential" slug="osmosis">The tendency of water to move; pure water is zero.</Term>
  <Term name="Turgid">A plant cell swollen with water, pressing on the cell wall.</Term>
</KeyTerms>
```

**A worksheet link:** `<WorksheetLink id="enzyme-activity-data" />`

## 6. Image rules

- Put files in `public/images/<type>/<slug>/` — `<type>` is `concept`, `molecule` or
  `case-study`, e.g. `public/images/case-study/lake-erie/eutrophication.png`.
- Reference them from the site root: `/images/case-study/lake-erie/eutrophication.png`
  (no `public/` in the path).
- Prefer **PNG, SVG or WebP**, each **under about 500 KB**; credit the source in the
  `<Figure>` `credit` attribute.
- Only use images you are allowed to use (your own, CC-licensed or public domain) —
  never scan or screenshot a textbook.

## 7. Writing style

- **Accurate and IB-level** — written for a strong 16–18 year old, matching the syllabus.
- **Define every term** the first time you use it, in plain language.
- **Use the IB's British terminology** — *partially permeable membrane*, *water
  potential*, *aluminium*, `-ise` spellings — and SI units.
- **Never copy textbook or website text.** Write it in your own words.
- **Do not invent numbers**, dates, statistics or citations. If you cannot source a
  figure, leave it out or mark it for review.
- **The `summary` is one sentence ≤ 180 characters, ending in a full stop.** Prefer short sentences and concrete examples over long, abstract paragraphs.

## 8. Pre-PR checklist

- [ ] `pnpm validate:content` passes with no errors.
- [ ] I opened `pnpm dev` and read the whole entry on the site.
- [ ] `title` ≤ 80 chars; `summary` is one sentence ≤ 180 chars ending in a full stop.
- [ ] `unit` (and `category` / `moleculeType` / `issue` if used) exactly match `content/taxonomy.ts`.
- [ ] Every required `<Section name="…">` is present, in order.
- [ ] Every `<Figure>` has a descriptive `alt` and its image exists in `public/`.
- [ ] Every `related` slug and `worksheets` id exists.
- [ ] Images are PNG/SVG/WebP, under ~500 KB, and credited.
- [ ] No copied text; every fact is one I can source.
- [ ] `updated` is today's date.

## 9. Git commands cheat-sheet

```bash
git checkout main
git pull
git checkout -b content/active-transport            # 1. branch

git add content/concepts/active-transport.mdx       # 2. save your work
git add public/images/concept/active-transport/
git commit -m "Add active transport concept"

git push -u origin content/active-transport         # 3. push
```

Then open the repo on GitHub: a **Compare & pull request** button appears — click it,
write a one-line description, and request a teammate as reviewer.

## 10. Troubleshooting

`pnpm validate:content` prints one block per problem. Common ones:

| Message mentions… | Fix |
| --- | --- |
| unknown `unit` / `category` / `moleculeType` / `subtype` / `issue` | Copy the exact id from `content/taxonomy.ts` |
| `title` / `summary` too long | Shorten to 80 / 180 characters |
| missing `alt` on a `<Figure>` | Add a plain-English description |
| image not found | Make `src` match the file in `public/` exactly (no `public/` in the path) |
| broken `related` | Fix the spelling, or create that entry first |
| unknown worksheet id | Use an id from `content/worksheets.json`, or ask the maintainer |
| missing required section | Add the missing `<Section>` in the right order |
| `summary` does not end with a full stop (warning) | Add the full stop |
| `ERR_MODULE_NOT_FOUND` | Always run `pnpm validate:content`, not `node` |

If an edit seems to have no effect, restart `pnpm dev` — content is cached while it runs.
Still stuck? Comment on your PR or ask the maintainer.
