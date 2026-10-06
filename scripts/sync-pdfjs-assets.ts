/**
 * Copies the pdf.js runtime assets the browser needs into `public/`, so the in-app
 * viewer renders text and scanned images correctly.
 *
 * - `pdf.worker.min.mjs`   — the parser worker.
 * - `standard_fonts/`      — Type1/Helvetica substitution data. Without it, PDFs that
 *                            reference non-embedded standard fonts render blank text
 *                            (pdf.js raises `standardFontDataUrl`).
 * - `wasm/`                — JBIG2 / JPEG2000 / qcms decoders used by scanned worksheets.
 *
 * `cmaps/` is intentionally skipped: it is ~1.6 MB of CJK encodings that a biology
 * worksheet set will not use. Add it here if you ever host a CJK PDF.
 *
 * Run: pnpm sync:pdfjs
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

/**
 * Resolve the pdfjs-dist copy that `react-pdf` itself loads, not merely the top-level
 * one. react-pdf pins an exact pdfjs-dist version, and the worker protocol is not
 * stable across minor releases — mixing them fails at runtime with
 * `Unknown action from worker: test` while the viewer sits on its loading state.
 */
function resolvePdfjsDist(): string {
  const require = createRequire(
    path.join(process.cwd(), "node_modules", "react-pdf", "package.json"),
  );
  try {
    return path.dirname(require.resolve("pdfjs-dist/package.json"));
  } catch {
    console.warn(
      "  ! could not resolve pdfjs-dist via react-pdf; falling back to the top-level copy.",
    );
    return path.join(process.cwd(), "node_modules", "pdfjs-dist");
  }
}

const SRC = resolvePdfjsDist();
const DEST = path.join(process.cwd(), "public");

function copyFile(from: string, to: string) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  console.log(`  ✓ ${path.relative(process.cwd(), to)}`);
}

function copyDir(from: string, to: string) {
  if (!fs.existsSync(from)) {
    console.warn(`  ! skipped missing ${path.relative(process.cwd(), from)}`);
    return;
  }
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    // Licences travel with the binaries.
    if (entry.isFile() && !/\.(wasm|woff2?|ttf|otf|pfb|pfa|txt)$/.test(entry.name) && !entry.name.startsWith("LICENSE")) {
      continue;
    }
    const s = path.join(from, entry.name);
    const d = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else copyFile(s, d);
  }
}

if (!fs.existsSync(SRC)) {
  console.error(
    "✗ node_modules/pdfjs-dist not found. Run `pnpm install` first.",
  );
  process.exit(1);
}

const { version } = JSON.parse(
  fs.readFileSync(path.join(SRC, "package.json"), "utf8"),
) as { version: string };

console.log(`Syncing pdf.js assets into public/ from pdfjs-dist@${version} …\n`);

copyFile(
  path.join(SRC, "build", "pdf.worker.min.mjs"),
  path.join(DEST, "pdf.worker.min.mjs"),
);
copyDir(path.join(SRC, "standard_fonts"), path.join(DEST, "standard_fonts"));
copyDir(path.join(SRC, "wasm"), path.join(DEST, "wasm"));

console.log("\npdf.js assets in place.\n");
