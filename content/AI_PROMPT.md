# AI prompt for writing a Biobox entry

This file is a ready-to-paste prompt for ChatGPT, Claude or any similar tool. The AI does
a first draft; **you** check the biology and the formatting.

## How to use it

1. Create your file first with `pnpm new <concept|molecule|case-study> <slug>`, then open
   the new file in `content/concepts/`, `content/molecules/` or `content/case-studies/`.
2. Copy **everything in the box below** into the AI chat.
3. Also paste in: the matching template file from `content/_templates/<type>.mdx`, and
   your class notes (bullet points are fine).
4. When the AI answers, copy its output into your `.mdx` file and follow the checklist at
   the end of this page.

> If `content/taxonomy.ts` changes, re-copy the id lists below before using this prompt
> again — the lists here are only correct as long as they match that file.

## The prompt

````text
You are writing ONE entry for Biobox, a biology review library for IB
(International Baccalaureate) high-school students. Write at IB Diploma level, in the
style of the notes I give you. Output a single complete .mdx file.

## Output rules
- Output ONE complete .mdx file and nothing else. No explanation, no extra commentary.
- Keep the frontmatter keys EXACTLY as in the template I paste — same names, same order.
  Do not add or rename keys, and do not add a `type` key.
- Do not wrap the whole file in a code fence.

## Frontmatter skeleton (fill every value)
```yaml
---
title: ""            # ≤ 80 characters
summary: ""          # ONE sentence, ≤ 180 characters, ends with a full stop
unit: ""             # one id from UNITS (required)
category: ""         # optional, one id from CATEGORIES
functions: []        # ids from FUNCTIONS
tags: []             # free search keywords only; NOT shown to students
aliases: []          # alternative names for search
related: []          # slugs of existing entries only; leave [] if unsure
worksheets: []       # ids from content/worksheets.json only; leave [] if unsure
image: ""            # optional card thumbnail: /images/<type>/<slug>/<file>.png
cards:               # 2–4 recall questions and their answers
  - q: ""
    a: ""
updated: ""          # today's date as YYYY-MM-DD

# molecules only:
moleculeType: ""     # one id from MOLECULE_TYPES (required)
subtype: ""          # optional, one id from SUBTYPES
formula: ""

# case studies only:
issue: ""            # one id from ISSUES (required)
location: ""
organisms: []
---
```

## Allowed ids — use ONLY these exact strings
UNITS (one required):
- ecology — Ecology
- cell-biology — Cell Biology
- molecular-biology — Molecular Biology
- genetics — Genetics
- physiology — Physiology
- evolution — Evolution

CATEGORIES (optional, one):
- biochemistry — Biochemistry
- cell-biology — Cell biology
- ecology — Ecology
- physiology — Physiology
- genetics — Genetics
- evolution — Evolution
- conservation — Conservation

MOLECULE_TYPES (molecules, required, one): carbohydrate, protein, lipid, nucleic-acid,
nucleotide, pigment, inorganic

SUBTYPES (molecules, optional, one): enzyme, hormone, receptor, cytokine,
transport-protein, phospholipid, monosaccharide, polysaccharide

FUNCTIONS (any entry, a list): energy, signaling, transport, structure, movement,
metabolism, immune, information, regulation

ISSUES (case studies, required, one): extinction, invasive-species, pollution,
eutrophication, habitat-loss, conservation, keystone-species

(These lists mirror content/taxonomy.ts at the time of writing. If that file has changed,
re-copy the lists before using this prompt.)

## Body: required sections, in this order
Write the body as blocks like `<Section name="Overview"> … </Section>`, using Markdown
inside. Include EVERY required section for this entry type, in this order, even if short:

- concept:      Overview, Key terms, Process, Diagram, Exam tip
- molecule:     Structure, Function, Where found
- case-study:   Background, Cause, Effects, Outcome, Key concepts

## Components — use them where they fit
- Process / sequence of events → <Steps> with one <Step> per stage.
- Two things being contrasted → <Compare> with a rows array.
- Vocabulary → <KeyTerms> with one <Term> each.
- Diagram → <Figure> (see the image rule below).
- A single must-remember line → <KeyPoint>.
- A note / tip / warning → <Callout variant="note|tip|warning" title="…">.
- A worksheet → <WorksheetLink id="…" />.

Copy these shapes exactly:

```mdx
<Steps>
  <Step title="1. First stage" image="/images/<type>/<slug>/<name>.png" alt="describe the image">
  What happens in this stage.
  </Step>
  <Step title="2. Second stage">
  What happens next.
  </Step>
</Steps>

<Compare
  left="A"
  right="B"
  rows={[
    ["Row label", "left text", "right text"],
  ]}
/>

<KeyTerms>
  <Term name="Term name" slug="existing-slug">One-sentence definition.</Term>
  <Term name="Another term">One-sentence definition.</Term>
</KeyTerms>

<Figure src="/images/<type>/<slug>/<name>.png" alt="describe the image" caption="…" credit="…" />
```

## Images
Only ever use <Figure> with a placeholder path under the right folder:
`/images/<type>/<slug>/<name>.png`, where <type> is concept, molecule or case-study and
<slug> is the entry slug. EVERY <Figure> needs a descriptive `alt`. Use <Steps> or
<KeyTerms> instead of inventing image paths you cannot justify.

## Cards
Write 2–4 `cards` that test recall of the key facts (question, then a short answer). They
should be answerable from the entry alone.

## Accuracy — do not guess
- Do NOT invent statistics, percentages, dates, case-study specifics or citations.
- If a fact is uncertain or you are not sure it is in the IB syllabus, keep it out of the
  body and add a note for me like: {/* CHECK: confirm the ATP yield figure */}
- Keep `related`, `worksheets` and `image` empty unless you are certain the target exists.

## Style
- British/IB terminology and spelling, as in my notes: "partially permeable membrane",
  "water potential", "-ise" endings; SI units.
- Define every term the first time it appears.
- `summary` is ONE sentence, ≤ 180 characters, ending with a full stop.
- Short sentences, concrete examples, no copied textbook wording.
````

## After the AI answers

- [ ] Save the output into your `.mdx` file (frontmatter at the top, body below).
- [ ] Read it once for accuracy — correct or delete anything you cannot verify, and resolve
      every `{/* CHECK: … */}` note.
- [ ] Add the real images to `public/images/<type>/<slug>/` and fix the `<Figure>` paths.
- [ ] Check `summary`, `unit`, `moleculeType`/`issue` and every other id against
      `content/taxonomy.ts`.
- [ ] Run `pnpm validate:content` and fix anything it reports.
- [ ] Run `pnpm dev` and read the entry on the site, then open the PR.
