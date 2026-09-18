import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { RawEntry } from '../src/content-engine/entry.ts';
import type { ReferenceBundle } from '../src/content-engine/reference.ts';
import type { Kind } from '../src/content-engine/types.ts';

export function reference(overrides: Partial<ReferenceBundle> = {}): ReferenceBundle {
  return {
    units: new Set(['unit-placeholder']),
    moleculeTypeSubtypes: new Map([
      ['lipid', ['phospholipid', 'steroid']],
      ['carb', []],
    ]),
    functions: new Set(['energy']),
    conceptCategories: new Set(['ecology']),
    tags: new Set(['ecology']),
    ...overrides,
  };
}

export const emptyReference: ReferenceBundle = {
  units: new Set(),
  moleculeTypeSubtypes: new Map(),
  functions: new Set(),
  conceptCategories: new Set(),
  tags: new Set(),
};

export function defaultBody(kind: Kind): string {
  const blocks: Record<Kind, string[]> = {
    molecule: ['Definition', 'Diagram'],
    concept: ['Definition', 'Diagram'],
    case: ['Definition', 'Diagram', 'Background', 'Mechanism', 'Evidence'],
    resource: [],
    help: ['Answer'],
  };
  return blocks[kind].map((name) => `## ${name}\nSample text.\n`).join('\n');
}

export function defaultFrontmatter(kind: Kind, slug: string): Record<string, unknown> {
  const common = {
    title: 'Sample Title',
    slug,
    kind,
    author: 'tester',
    updatedAt: '2026-09-18',
    sample: slug.startsWith('sample-'),
  };

  switch (kind) {
    case 'molecule':
      return {
        ...common,
        units: ['unit-placeholder'],
        level: 'BOTH',
        tags: ['ecology'],
        sources: [{ label: 'Oxford IB Biology 2023, p.123' }],
        exampleQ: { question: 'Q', answer: 'A' },
        type: 'lipid',
        subtype: 'phospholipid',
        functions: ['energy'],
      };
    case 'concept':
      return {
        ...common,
        units: ['unit-placeholder'],
        level: 'SL',
        tags: ['ecology'],
        sources: [{ label: 'IB Biology Guide 2023' }],
        exampleQ: { question: 'Q', answer: 'A' },
        category: 'ecology',
      };
    case 'case':
      return {
        ...common,
        units: ['unit-placeholder'],
        level: 'BOTH',
        tags: ['ecology'],
        sources: [{ label: 'Oxford IB Biology 2023, p.311' }],
        exampleQ: { question: 'Q', answer: 'A' },
      };
    case 'resource':
      return {
        ...common,
        resourceKind: 'book',
        url: 'https://example.com/book',
        why: 'Matches the current syllabus.',
      };
    case 'help':
      return { ...common, order: 0 };
  }
}

export interface RawEntryOptions {
  kind: Kind;
  slug?: string;
  fileName?: string;
  frontmatter?: Record<string, unknown>;
  body?: string;
}

export function rawEntry(options: RawEntryOptions): RawEntry {
  const slug = options.slug ?? 'sample-term';
  const frontmatter = {
    ...defaultFrontmatter(options.kind, slug),
    ...(options.frontmatter ?? {}),
  };
  return {
    path: `content/${options.kind}/${options.fileName ?? `${slug}.md`}`,
    directoryKind: options.kind,
    fileName: options.fileName ?? `${slug}.md`,
    frontmatter,
    body: options.body ?? defaultBody(options.kind),
  };
}

export function without(
  frontmatter: Record<string, unknown>,
  ...fields: string[]
): Record<string, unknown> {
  const copy = { ...frontmatter };
  for (const field of fields) delete copy[field];
  return copy;
}

export function tempContentDir(files: Record<string, string>): string {
  const directory = mkdtempSync(join(tmpdir(), 'biobox-content-'));
  for (const [relativePath, contents] of Object.entries(files)) {
    const fullPath = join(directory, relativePath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, contents, 'utf8');
  }
  return directory;
}

export function entryFile(frontmatter: Record<string, unknown>, body = ''): string {
  const lines: string[] = ['---'];
  for (const [key, value] of Object.entries(frontmatter)) {
    lines.push(`${key}: ${JSON.stringify(value)}`);
  }
  lines.push('---', body);
  return lines.join('\n');
}
