import fs from "node:fs";
import path from "node:path";
import {
  ContentError,
  entryFilePath,
  getAllEntries,
  getUnits,
  getWorksheets,
  validateContent,
} from "../lib/content/load";
import { REQUIRED_SECTIONS } from "../content/taxonomy";
import type { Entry } from "../lib/content/types";

/**
 * Standalone content check so the site owner can lint their own writing without a
 * full build. Prints one block per offending file/field and exits non-zero.
 *
 * Fatal (exit 1): schema violations, broken `related`/`worksheets` references,
 * a `<Figure>` or `<Step image>` without a non-empty `alt`, or an image path
 * under `/images/` that does not exist in `public/`.
 * Advisory (exit 0): a missing required `<Section>`, empty `functions`, an
 * entry with no `related` links, an unlinked worksheet.
 *
 * Run: pnpm validate:content
 */

const TYPE_LABELS: Record<Entry["type"], string> = {
  molecule: "molecules",
  concept: "concepts",
  "case-study": "case studies",
};

/** `<Figure …>` / `<Step …>` open tag, attributes captured verbatim. */
const MDX_ELEMENT = /<(Figure|Step)\b([^>]*?)\/?>/g;

/** Read one JSX attribute (`name="…"`, `name='…'`) out of an open-tag match. */
const ATTR_PATTERNS = new Map<string, RegExp>();

function attr(attributes: string, name: string): string | undefined {
  let pattern = ATTR_PATTERNS.get(name);
  if (!pattern) {
    pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
    ATTR_PATTERNS.set(name, pattern);
  }
  const match = pattern.exec(attributes);
  return match?.[1] ?? match?.[2];
}

/** Only `/images/…` paths are checked: anything else may be remote. */
function imageExists(src: string): boolean {
  if (!src.startsWith("/images/")) return true;
  return fs.existsSync(path.join(process.cwd(), "public", src.replace(/^\//, "")));
}

/** Body-level checks that must fail the run, one entry per problem. */
function checkImages(entry: Entry): string[] {
  const where = entryFilePath(entry);
  const problems: string[] = [];

  if (entry.image && !imageExists(entry.image)) {
    problems.push(
      `${where}\n      image: "${entry.image}" not found in public/${entry.image.replace(/^\//, "")}.`,
    );
  }

  // Commented-out examples are instructions, not content: `{/* <Figure … /> */}`
  // is exactly how the templates suggest an image, so it must not fail the run.
  const body = entry.body.replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

  for (const match of body.matchAll(MDX_ELEMENT)) {
    const [tag, attributes] = [match[1], match[2] ?? ""];
    const alt = attr(attributes, "alt")?.trim();
    const src = tag === "Figure" ? attr(attributes, "src") : attr(attributes, "image");

    // A `<Step>` only needs alt text when it actually shows an image.
    const showsImage = tag === "Figure" || Boolean(src);
    if (showsImage && !alt) {
      problems.push(
        `${where}\n      <${tag}>: needs a non-empty \`alt\` describing the image.`,
      );
    }
    if (src && !imageExists(src)) {
      problems.push(
        `${where}\n      <${tag}>: "${src}" not found in public/${src.replace(/^\//, "")}.`,
      );
    }
  }

  return problems;
}

/** Advisory checks — printed, never fatal. */
function collectWarnings(entries: Entry[]): string[] {
  const warnings: string[] = [];
  const linked = new Set<string>();

  for (const entry of entries) {
    const where = entryFilePath(entry);

    for (const name of REQUIRED_SECTIONS[entry.type]) {
      if (!entry.body.includes(`<Section name="${name}"`)) {
        warnings.push(
          `${where} — no \`<Section name="${name}">\`; the body is missing a required section.`,
        );
      }
    }

    if (!entry.functions.length) {
      warnings.push(
        `${where} — no \`functions\`; the entry will not appear under any function filter.`,
      );
    }

    if (!entry.related.length) {
      warnings.push(`${where} — no \`related\`; the entry is a dead end.`);
    }

    if (!entry.summary.endsWith(".") && entry.summary.length > 60) {
      warnings.push(`${where} — \`summary\` does not end with a full stop.`);
    }

    for (const id of entry.worksheets) linked.add(id);
  }

  // Orphan check: a worksheet nothing links to is invisible except on its own page.
  for (const worksheet of getWorksheets()) {
    if (!linked.has(worksheet.id)) {
      warnings.push(
        `content/worksheets.json — "${worksheet.id}" is not linked from any entry.`,
      );
    }
  }

  return warnings;
}

function report(error: unknown): never {
  if (error instanceof ContentError) {
    console.error(`\n✗ ${error.message}`);
    process.exit(1);
  }
  throw error;
}

function main() {
  console.log("Validating content…\n");

  let entries: Entry[] = [];

  try {
    const { entries: count, worksheets } = validateContent();
    entries = getAllEntries();

    console.log(`  ✓ ${count} entries parsed and schema-valid`);
    console.log(`  ✓ ${worksheets} worksheets in the manifest`);
    console.log(`  ✓ all \`related\` slugs resolve`);
    console.log(`  ✓ all \`worksheets\` ids resolve`);
    console.log(`  ✓ every worksheet PDF exists in public/`);

    // Images are checked here rather than in the loader: reading `public/` is a
    // site-lint concern, and a missing image must not silently ship.
    const problems = entries.flatMap(checkImages);
    if (problems.length) throw new ContentError(problems);

    console.log(`  ✓ every \`image\` and MDX image path exists, with non-empty alt text`);
  } catch (error) {
    report(error);
  }

  const warnings = collectWarnings(entries);

  const byType = new Map<Entry["type"], number>();
  for (const entry of entries) {
    byType.set(entry.type, (byType.get(entry.type) ?? 0) + 1);
  }

  console.log("\nEntries by type:");
  for (const [type, label] of Object.entries(TYPE_LABELS)) {
    console.log(`  ${label}: ${byType.get(type as Entry["type"]) ?? 0}`);
  }

  console.log("\nEntries by unit:");
  for (const unit of getUnits()) {
    console.log(`  ${unit.label}: ${unit.count}`);
  }

  if (warnings.length) {
    console.log(`\n${warnings.length} advisory warning${warnings.length === 1 ? "" : "s"}:\n`);
    for (const warning of warnings) console.log(`  ! ${warning}`);
    console.log("");
  } else {
    console.log("\nNo advisory warnings.\n");
  }

  const outDir = path.join(process.cwd(), "out");
  if (!fs.existsSync(outDir)) {
    console.log("Note: `out/` does not exist yet — run `pnpm build` to produce the site.\n");
  }

  console.log("Content OK.\n");
}

main();
