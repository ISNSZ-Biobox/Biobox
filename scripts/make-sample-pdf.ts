/**
 * Generates the placeholder worksheet PDFs that ship with the seed content, so the
 * in-app viewer is testable before the site owner supplies real worksheets.
 *
 * Deliberately dependency-free: a minimal Type1/Helvetica single-column writer is
 * about 80 lines and avoids pulling a PDF library into the toolchain for this.
 *
 * Run: pnpm make:sample-pdfs
 */
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.join(process.cwd(), "public", "worksheets");

type Doc = { file: string; title: string; lines: string[] };

/** Escape the characters that are special inside a PDF literal string. */
function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** Break a line to a conservative width for Helvetica at the given size. */
function wrap(text: string, size: number): string[] {
  const max = Math.floor((595 - 100) / (size * 0.5));
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    if (!cur.length) cur = w;
    else if ((cur + " " + w).length <= max) cur += " " + w;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function buildPdf(doc: Doc): Buffer {
  const pageHeight = 842;
  const pageWidth = 595;
  const marginX = 50;
  const top = 780;
  const lineHeight = 16;
  const linesPerPage = Math.floor((top - 60) / lineHeight);

  // Flatten every logical line to wrapped physical lines, tagged by size.
  type Physical = { text: string; size: number };
  const physical: Physical[] = [];
  for (const raw of doc.lines) {
    if (raw === "") {
      physical.push({ text: "", size: 11 });
      continue;
    }
    const size = raw.startsWith("# ") ? 16 : raw.startsWith("- ") ? 11 : 11.5;
    const body = raw.startsWith("# ") ? raw.slice(2) : raw;
    for (const l of wrap(body, size)) physical.push({ text: l, size });
  }

  const pages: Physical[][] = [];
  for (let i = 0; i < physical.length; i += linesPerPage) {
    pages.push(physical.slice(i, i + linesPerPage));
  }
  if (!pages.length) pages.push([{ text: "", size: 11 }]);

  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length; // 1-based object number
  };

  // Reserve object numbers: 1 = Catalog, 2 = Pages, then per page a Page + a Contents,
  // and finally the shared font.
  const fontNum = 3 + pages.length * 2;
  const pageNums: number[] = [];
  const contentNums: number[] = [];

  for (let p = 0; p < pages.length; p++) {
    const pageNum = 3 + p * 2;
    pageNums.push(pageNum);
    contentNums.push(pageNum + 1);
  }

  // 1: Catalog
  add(`<< /Type /Catalog /Pages 2 0 R >>`);
  // 2: Pages
  add(
    `<< /Type /Pages /Kids [${pageNums
      .map((n) => `${n} 0 R`)
      .join(" ")}] /Count ${pages.length} >>`,
  );

  for (let p = 0; p < pages.length; p++) {
    // Page object
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] ` +
        `/Resources << /Font << /F1 ${fontNum} 0 R >> >> /Contents ${contentNums[p]} 0 R >>`,
    );

    // Content stream
    const ops: string[] = ["BT"];
    let y = top;
    for (const line of pages[p]) {
      ops.push("/F1 " + line.size + " Tf");
      ops.push(`1 0 0 1 ${marginX} ${y} Tm`);
      ops.push(`(${esc(line.text)}) Tj`);
      y -= lineHeight;
    }
    ops.push("ET");
    const stream = ops.join("\n");
    add(
      `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
    );
  }

  // Font
  add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`);

  if (objects.length !== fontNum) {
    throw new Error(
      `Object numbering drift: expected ${fontNum} objects, built ${objects.length}.`,
    );
  }

  // Assemble with a byte-accurate xref table.
  const header = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  let pdf = header;
  const offsets: number[] = [];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += `0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "latin1");
}

const DOCS: Doc[] = [
  {
    file: "cell-structure-practice.pdf",
    title: "Cell structure — practice questions",
    lines: [
      "# Cell structure — practice questions",
      "",
      "SAMPLE PLACEHOLDER — replace with your own worksheet.",
      "",
      "1. State the function of each of the following: nucleus, mitochondrion,",
      "   ribosome, plasma membrane.",
      "",
      "2. Distinguish between a prokaryotic and a eukaryotic cell, referring to",
      "   three named features.",
      "",
      "3. Explain how the structure of the phospholipid bilayer is related to its",
      "   role as a partially permeable barrier.",
      "",
      "4. A student observes cells using a light microscope with a x40 objective",
      "   and a x10 eyepiece. Calculate the total magnification and the actual",
      "   diameter of a cell appearing 4 mm across.",
      "",
      "5. Outline the evidence that supports the endosymbiotic theory.",
    ],
  },
  {
    file: "cell-structure-answers.pdf",
    title: "Cell structure — answers",
    lines: [
      "# Cell structure — sample answers",
      "",
      "SAMPLE PLACEHOLDER — replace with your own answer key.",
      "",
      "1. Nucleus: contains the DNA that controls the cell's activities.",
      "   Mitochondrion: site of aerobic respiration; releases ATP.",
      "   Ribosome: site of protein synthesis.",
      "   Plasma membrane: controls the movement of substances into and out",
      "   of the cell.",
      "",
      "2. Prokaryotic: no membrane-bound nucleus; circular DNA; 70S ribosomes.",
      "   Eukaryotic: has a membrane-bound nucleus; linear DNA with histones;",
      "   80S ribosomes.",
      "",
      "4. Total magnification = 40 x 10 = x400.",
      "   4 mm / 400 = 0.01 mm = 10 micrometres.",
    ],
  },
  {
    file: "respiration-practice.pdf",
    title: "Respiration — practice questions",
    lines: [
      "# Respiration — practice questions",
      "",
      "SAMPLE PLACEHOLDER — replace with your own worksheet.",
      "",
      "1. Define aerobic respiration.",
      "",
      "2. State the precise location of glycolysis, the link reaction, the Krebs",
      "   cycle and oxidative phosphorylation in a eukaryotic cell.",
      "",
      "3. Explain why the yield of ATP from the complete oxidation of one glucose",
      "   molecule is greater than the yield from anaerobic respiration.",
      "",
      "4. Distinguish between oxidation and reduction, using NAD as your example.",
      "",
      "5. A respirometer records a fall of 0.8 cm3 in gas volume in 5 minutes.",
      "   Calculate the rate of oxygen uptake in cm3 per minute.",
    ],
  },
  {
    file: "enzyme-activity-data.pdf",
    title: "Enzyme activity — data-based worksheet",
    lines: [
      "# Enzyme activity — data-based worksheet",
      "",
      "SAMPLE PLACEHOLDER — replace with your own worksheet.",
      "",
      "A student investigates the effect of temperature on the rate of an",
      "enzyme-catalysed reaction. Results:",
      "",
      "  Temperature / C :  10   20   30   40   50   60   70",
      "  Rate / a.u.     :   8   17   29   41   38   19    3",
      "",
      "1. Plot these results as a suitable graph and describe the trend.",
      "",
      "2. Explain the shape of the curve between 10 C and 40 C.",
      "",
      "3. Explain the shape of the curve above 50 C, using the term",
      "   'denaturation'.",
      "",
      "4. State one variable that must be controlled in this investigation and",
      "   explain why it must be controlled.",
    ],
  },
];

fs.mkdirSync(OUT_DIR, { recursive: true });

let written = 0;
for (const doc of DOCS) {
  const pdf = buildPdf(doc);
  const target = path.join(OUT_DIR, doc.file);
  fs.writeFileSync(target, pdf);
  written++;
  console.log(
    `  ✓ ${path.relative(process.cwd(), target)} (${(pdf.length / 1024).toFixed(1)} KB)`,
  );
}

console.log(`\nGenerated ${written} placeholder PDFs in public/worksheets/.`);
