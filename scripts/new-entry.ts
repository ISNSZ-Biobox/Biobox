import fs from "node:fs";
import path from "node:path";

/**
 * Scaffold a new entry: copy the matching template into the right content
 * directory and create its image folder.
 *
 * Usage: pnpm new <concept|molecule|case-study> <kebab-slug>
 *
 * The slug is the filename and therefore the URL: `pnpm new concept osmosis`
 * makes `content/concepts/osmosis.mdx`, which is served at `/concepts/osmosis/`.
 */

const TYPES = {
  concept: { dir: "concepts", template: "concept.mdx" },
  molecule: { dir: "molecules", template: "molecule.mdx" },
  "case-study": { dir: "case-studies", template: "case-study.mdx" },
} as const;

type Kind = keyof typeof TYPES;

/** Lowercase kebab-case, no leading/trailing/double hyphens. */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function usage(message?: string): never {
  if (message) console.error(`\n✗ ${message}\n`);
  console.error(
    `Usage: pnpm new <concept|molecule|case-study> <kebab-slug>\n\n` +
      `  pnpm new concept osmosis\n` +
      `    → content/concepts/osmosis.mdx\n` +
      `    → public/images/concept/osmosis/.gitkeep\n`,
  );
  process.exit(1);
}

function main() {
  const [kindArg, slug, ...extra] = process.argv.slice(2);

  if (!kindArg || !slug || extra.length > 0) {
    usage("Expected exactly two arguments: a type and a slug.");
  }
  if (!(kindArg in TYPES)) {
    usage(
      `Unknown type "${kindArg}". Use one of: ${Object.keys(TYPES).join(", ")}.`,
    );
  }
  const kind = kindArg as Kind;
  if (!SLUG_PATTERN.test(slug)) {
    usage(
      `"${slug}" is not a kebab-case slug. Use lowercase words separated by single hyphens, e.g. lake-erie.`,
    );
  }

  const root = process.cwd();
  const { dir, template } = TYPES[kind];
  const templatePath = path.join(root, "content", "_templates", template);
  const entryPath = path.join(root, "content", dir, `${slug}.mdx`);
  const entryRel = path.relative(root, entryPath);
  const imageDir = path.join(root, "public", "images", kind, slug);
  const imageRel = path.relative(root, imageDir);

  if (!fs.existsSync(templatePath)) {
    usage(`Template missing: content/_templates/${template}.`);
  }
  if (fs.existsSync(entryPath)) {
    console.error(
      `\n✗ ${entryRel} already exists. Pick another slug or edit that file — nothing was overwritten.\n`,
    );
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(entryPath), { recursive: true });
  fs.copyFileSync(templatePath, entryPath);

  fs.mkdirSync(imageDir, { recursive: true });
  const gitkeep = path.join(imageDir, ".gitkeep");
  if (!fs.existsSync(gitkeep)) fs.writeFileSync(gitkeep, "");

  console.log(`
✓ ${entryRel}
✓ ${imageRel}/

Next steps:
  1. Open ${entryRel} and replace the "TODO" title and summary.
  2. Fill in every <Section>; delete the {/* … */} prompts as you go.
  3. Put images in ${imageRel}/ and reference them as /images/${kind}/${slug}/<file>.
  4. Run \`pnpm validate:content\`, then \`pnpm check\`.
`);
}

main();
